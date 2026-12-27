import { Vec } from './core/Vec.ts';
import type { World } from './core/World.ts';

/** 背景の草地。見た目だけで、ゲームには影響しない */
export class Meadow {
  private readonly tufts: Vec[];

  constructor(private readonly world: World) {
    this.tufts = Array.from(
      { length: 170 },
      () => new Vec(Math.random() * world.width, Math.random() * world.height),
    );
  }

  render(ctx: CanvasRenderingContext2D): void {
    const { width, height } = this.world;
    ctx.fillStyle = '#5f8a5e';
    ctx.beginPath();
    ctx.roundRect(0, 0, width, height, 18);
    ctx.fill();
    ctx.strokeStyle = '#7fa873';
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.strokeStyle = '#4d774f';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const { x, y } of this.tufts) {
      for (const lean of [-5, 0, 5]) {
        ctx.moveTo(x + lean * 0.4, y);
        ctx.lineTo(x + lean, y - 8 + Math.abs(lean) * 0.5);
      }
    }
    ctx.stroke();
  }
}
