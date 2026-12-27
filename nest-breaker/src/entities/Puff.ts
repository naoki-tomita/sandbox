import type { Vec } from '../core/Vec.ts';
import type { World } from '../core/World.ts';
import { Entity } from './Entity.ts';

const LIFE_SECONDS = 0.35;

/** 倒れたときの煙。広がって、自分で消える */
export class Puff extends Entity {
  private age = 0;

  constructor(position: Vec, radius: number) {
    super(position, radius);
  }

  override tick(_world: World, dt: number): void {
    this.age += dt;
    if (this.age >= LIFE_SECONDS) this.vanish();
  }

  protected override draw(ctx: CanvasRenderingContext2D): void {
    const progress = Math.min(1, this.age / LIFE_SECONDS);
    ctx.globalAlpha = 1 - progress;
    ctx.fillStyle = '#f3ead2';
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const reach = this.radius * (0.4 + progress);
      ctx.beginPath();
      ctx.arc(Math.cos(angle) * reach, Math.sin(angle) * reach, this.radius * 0.4 * (1 - progress), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
