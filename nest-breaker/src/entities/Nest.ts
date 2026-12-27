import type { Vec } from '../core/Vec.ts';
import type { World } from '../core/World.ts';
import { Monster } from './Monster.ts';

const SIGHT = 480;
const HATCH_INTERVAL = 2.2;
const BROOD_IN_PEACE = 2;
const BROOD_IN_DANGER = 5;

/** 敵の巣。動かないが、これも敵の一種。自分が産んだ子を数えていて、減ると産み足す */
export class Nest extends Monster {
  private brood: Monster[] = [];
  private untilHatch = 0;

  constructor(
    position: Vec,
    /** 何が生まれるか */
    private readonly hatch: (position: Vec) => Monster,
    private readonly color: string,
  ) {
    super(position, { radius: 32, hp: 12, speed: 0 });
  }

  protected override think(world: World, dt: number): void {
    this.brood = this.brood.filter((child) => child.alive);
    const limit = world.nearestFoe(this, SIGHT) ? BROOD_IN_DANGER : BROOD_IN_PEACE;
    if (this.brood.length >= limit) {
      this.untilHatch = HATCH_INTERVAL;
      return;
    }

    this.untilHatch -= dt;
    if (this.untilHatch <= 0) {
      const child = this.hatch(this.position.add(world.randomDirection().scale(this.radius + 20)));
      this.brood.push(child);
      world.spawn(child);
      this.untilHatch = HATCH_INTERVAL;
    }
  }

  /** 地面に根を張っているので、歩くことも、吹き飛ぶことも、押されることもない */
  protected override move(): boolean {
    return false;
  }

  /** ハートを拾っても直らない */
  override heal(): boolean {
    return false;
  }

  protected override drawBody(ctx: CanvasRenderingContext2D): void {
    const r = this.radius;
    // 生まれる直前にふくらむ
    const swell = this.untilHatch < 0.6 ? 1 + Math.sin(this.age * 30) * 0.04 : 1;
    ctx.scale(swell, swell);

    ctx.fillStyle = this.tint('#5a4636');
    ctx.beginPath();
    ctx.moveTo(-r * 1.1, r * 0.8);
    ctx.bezierCurveTo(-r, -r * 1.5, r, -r * 1.5, r * 1.1, r * 0.8);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = this.tint('#7a6049');
    ctx.lineWidth = 3;
    for (const y of [0.5, 0.05, -0.4]) {
      ctx.beginPath();
      ctx.ellipse(0, r * y, r * (0.72 + y * 0.35), r * 0.18, 0, 0, Math.PI);
      ctx.stroke();
    }

    ctx.fillStyle = '#241c18';
    ctx.beginPath();
    ctx.arc(0, r * 0.25, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(0, r * 0.25, r * 0.2 + Math.sin(this.age * 3) * 2, 0, Math.PI * 2);
    ctx.fill();

    if (this.hp < this.maxHp) {
      ctx.fillStyle = 'rgba(20, 30, 28, 0.6)';
      ctx.fillRect(-r, -r * 1.35, r * 2, 6);
      ctx.fillStyle = '#ffd66b';
      ctx.fillRect(-r, -r * 1.35, (r * 2 * this.hp) / this.maxHp, 6);
    }
  }
}
