import type { Vec } from '../core/Vec.ts';
import type { World } from '../core/World.ts';
import { Arrow } from './Arrow.ts';
import { Monster } from './Monster.ts';

const SIGHT = 340;
const TOO_CLOSE = 150;
const TOO_FAR = 240;
const SHOT_INTERVAL = 2;
/** 撃つ前に立ち止まって狙う秒数 */
const AIM_SECONDS = 0.5;

/** 近づかれると下がり、離れると追い、ちょうどよい距離から矢を射る */
export class Archer extends Monster {
  private untilShot = SHOT_INTERVAL;

  constructor(position: Vec) {
    super(position, { radius: 14, hp: 2, speed: 85 });
  }

  protected override think(world: World, dt: number): void {
    const foe = world.nearestFoe(this, SIGHT);
    if (!foe) {
      this.untilShot = SHOT_INTERVAL;
      return;
    }

    const toFoe = foe.position.sub(this.position);
    this.untilShot -= dt;
    if (this.untilShot > AIM_SECONDS) this.keepDistance(world, toFoe, dt);
    this.facing = toFoe.unit;

    if (this.untilShot <= 0) {
      this.untilShot = SHOT_INTERVAL;
      world.spawn(new Arrow(this.position.add(this.facing.scale(this.radius)), this.facing, this.team));
    }
  }

  private keepDistance(world: World, toFoe: Vec, dt: number): void {
    if (toFoe.length < TOO_CLOSE) this.walk(world, toFoe.unit.scale(-1), dt);
    else if (toFoe.length > TOO_FAR) this.walk(world, toFoe.unit, dt);
  }

  protected override drawBody(ctx: CanvasRenderingContext2D): void {
    const r = this.radius;
    ctx.fillStyle = this.tint('#6b5aa6');
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.9);
    ctx.quadraticCurveTo(r * 1.3, -r * 0.6, r, r * 0.8);
    ctx.lineTo(-r, r * 0.8);
    ctx.quadraticCurveTo(-r * 1.3, -r * 0.6, 0, -r * 1.9);
    ctx.fill();

    ctx.fillStyle = '#e9dcc3';
    ctx.beginPath();
    ctx.arc(this.facing.x * 3, -r * 0.35, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
    this.drawEyes(ctx, r * 0.22, -r * 0.35, 1.8);

    // 弓。狙っている間は弦を引く
    const pull = this.untilShot < AIM_SECONDS ? (1 - this.untilShot / AIM_SECONDS) * 8 : 0;
    ctx.rotate(this.facing.angle);
    ctx.strokeStyle = '#4a3222';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(r * 0.6, 0, r * 0.9, -1.1, 1.1);
    ctx.stroke();
    ctx.strokeStyle = '#fff6df';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(r, -r * 0.8);
    ctx.lineTo(r - pull, 0);
    ctx.lineTo(r, r * 0.8);
    ctx.stroke();
  }
}
