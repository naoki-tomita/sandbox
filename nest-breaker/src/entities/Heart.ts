import type { Vec } from '../core/Vec.ts';
import type { World } from '../core/World.ts';
import { Entity } from './Entity.ts';

const LIFE_SECONDS = 9;

/** 落ちているハート。触れた相手に回復を持ちかけて、最初に受け取った相手のものになる（敵でもよい） */
export class Heart extends Entity {
  private age = 0;

  constructor(position: Vec) {
    super(position, 10);
  }

  override tick(world: World, dt: number): void {
    this.age += dt;
    const taken = world.touching(this).some((other) => other.heal(1));
    if (taken || this.age >= LIFE_SECONDS) this.vanish();
  }

  protected override draw(ctx: CanvasRenderingContext2D): void {
    // 消える前の 2 秒は点滅する
    if (this.age > LIFE_SECONDS - 2 && Math.floor(this.age * 10) % 2 === 0) return;
    ctx.translate(0, Math.sin(this.age * 5) * 2);
    ctx.fillStyle = '#ff7d6b';
    ctx.beginPath();
    ctx.moveTo(0, 9);
    ctx.bezierCurveTo(-16, -2, -8, -13, 0, -5);
    ctx.bezierCurveTo(8, -13, 16, -2, 0, 9);
    ctx.fill();
  }
}
