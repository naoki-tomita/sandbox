import type { Controls } from '../core/Controls.ts';
import type { Vec } from '../core/Vec.ts';
import type { World } from '../core/World.ts';
import { Character } from './Character.ts';
import { Slash } from './Slash.ts';

const ATTACK_INTERVAL = 0.32;

/**
 * 操作キャラ。敵との違いは、何をするかを決めるときに操作（Controls）を見ることだけ。
 */
export class Player extends Character {
  private cooldown = 0;

  constructor(
    position: Vec,
    private readonly controls: Controls,
  ) {
    super(position, 'hero', { radius: 14, hp: 6, speed: 190, guardSeconds: 0.9 });
  }

  protected override think(world: World, dt: number): void {
    this.walk(world, this.controls.direction, dt);

    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.cooldown === 0 && this.controls.takeAttack()) {
      this.cooldown = ATTACK_INTERVAL;
      world.spawn(new Slash(this, this.facing));
    }
  }

  protected override drawBody(ctx: CanvasRenderingContext2D): void {
    // 攻撃を受けない間は点滅する
    if (this.guard > 0 && Math.floor(this.age * 16) % 2 === 0) ctx.globalAlpha = 0.4;

    // 後ろになびくマフラー
    const sway = Math.sin(this.age * 9) * 3;
    ctx.strokeStyle = this.tint('#e4573d');
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.lineTo(-this.facing.x * 20 - this.facing.y * sway, 2 - this.facing.y * 20 + this.facing.x * sway);
    ctx.stroke();

    ctx.fillStyle = this.tint('#f6ecd4');
    ctx.beginPath();
    ctx.arc(0, -3, this.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = this.tint('#e4573d');
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, -3, this.radius - 2, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();

    // 目は向いているほうに寄る
    ctx.fillStyle = '#22302f';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(this.facing.x * 6 + side * 4, -5 + this.facing.y * 4, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
