import type { Vec } from '../core/Vec.ts';
import type { World } from '../core/World.ts';
import { Entity, type Hit, type Team } from './Entity.ts';

const SPEED = 250;
const PUSH = 220;

/** 飛んでいく矢。敵側の攻撃を受けると、その向きに打ち返されて、打ち返した側の矢になる */
export class Arrow extends Entity {
  constructor(
    position: Vec,
    private direction: Vec,
    private side: Team,
  ) {
    super(position, 6);
  }

  override tick(world: World, dt: number): void {
    this._position = this._position.add(this.direction.scale(SPEED * dt));
    if (!world.contains(this._position)) {
      this.vanish();
      return;
    }

    const hit = { from: this.side, damage: 1, push: this.direction.scale(PUSH) };
    if (world.touching(this).some((other) => other.takeHit(hit, world))) this.vanish();
  }

  override takeHit(hit: Hit): boolean {
    if (hit.from === this.side || hit.push.length === 0) return false;
    this.side = hit.from;
    this.direction = hit.push.unit;
    return true;
  }

  protected override draw(ctx: CanvasRenderingContext2D): void {
    ctx.rotate(this.direction.angle);
    ctx.strokeStyle = this.side === 'hero' ? '#fffaf0' : '#2b2440';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(8, 0);
    ctx.moveTo(2, -5);
    ctx.lineTo(9, 0);
    ctx.lineTo(2, 5);
    ctx.stroke();
  }
}
