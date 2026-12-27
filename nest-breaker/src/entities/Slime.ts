import { Vec } from '../core/Vec.ts';
import type { World } from '../core/World.ts';
import { Monster } from './Monster.ts';

const SIGHT = 260;
const HOP_SECONDS = 0.4;

const SIZES = {
  big: { radius: 17, hp: 2, speed: 150 },
  small: { radius: 10, hp: 1, speed: 185 },
};

/** ひと休みしては跳ねる。相手が見えれば相手へ、見えなければ気ままに。大きいのは倒すと 2 匹に分かれる */
export class Slime extends Monster {
  private rest = 0.5;
  private hop = 0;
  private direction = Vec.ZERO;

  constructor(
    position: Vec,
    private readonly size: keyof typeof SIZES = 'big',
  ) {
    super(position, SIZES[size]);
  }

  protected override think(world: World, dt: number): void {
    if (this.hop > 0) {
      this.hop -= dt;
      this.walk(world, this.direction, dt);
      this.bump(world);
      return;
    }

    this.rest -= dt;
    if (this.rest <= 0) {
      const foe = world.nearestFoe(this, SIGHT);
      this.direction = foe ? foe.position.sub(this.position).unit : world.randomDirection();
      this.hop = HOP_SECONDS;
      this.rest = 0.4 + world.random() * 0.6;
    }
  }

  protected override onDeath(world: World): void {
    if (this.size === 'small') {
      super.onDeath(world);
      return;
    }
    const side = world.randomDirection();
    for (const offset of [side.scale(12), side.scale(-12)]) {
      const child = new Slime(world.clamp(this.position.add(offset), SIZES.small.radius), 'small');
      // 親を倒した一振りに巻き込まれないようにする
      child.guard = 0.3;
      world.spawn(child);
    }
  }

  protected override drawBody(ctx: CanvasRenderingContext2D): void {
    const air = this.hop > 0 ? Math.sin((1 - this.hop / HOP_SECONDS) * Math.PI) : 0;
    const squash = air > 0 ? 1 + air * 0.15 : 1 + Math.sin(this.age * 6) * 0.05;
    const r = this.radius;

    ctx.translate(0, r * 0.8 - air * 16);
    ctx.scale(1 / squash, squash);
    ctx.fillStyle = this.tint('#6fd0b4');
    ctx.beginPath();
    ctx.moveTo(-r * 1.05, 0);
    ctx.bezierCurveTo(-r * 1.1, -r * 2.2, r * 1.1, -r * 2.2, r * 1.05, 0);
    ctx.quadraticCurveTo(0, r * 0.35, -r * 1.05, 0);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.4, -r * 1.2, r * 0.2, r * 0.12, -0.6, 0, Math.PI * 2);
    ctx.fill();
    this.drawEyes(ctx, r * 0.35, -r * 0.7, r * 0.14);
  }
}
