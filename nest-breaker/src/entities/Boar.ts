import { Vec } from '../core/Vec.ts';
import type { World } from '../core/World.ts';
import { Monster } from './Monster.ts';

const SIGHT = 280;
const CHARGE_SPEED = 430;

type Mood = 'stroll' | 'aim' | 'charge' | 'dizzy';

/** 相手を見つけると、力を溜めてまっすぐ突進する。途中で曲がれず、地面の端に激突すると目を回す */
export class Boar extends Monster {
  private mood: Mood = 'stroll';
  /** 今の気分でいる残り秒数 */
  private left = 0.8;
  private direction = Vec.ZERO;

  constructor(position: Vec) {
    super(position, { radius: 18, hp: 3, speed: 55 });
  }

  protected override think(world: World, dt: number): void {
    this.left -= dt;
    switch (this.mood) {
      case 'stroll':
        this.stroll(world, dt);
        break;
      case 'aim':
        if (this.left <= 0) this.become('charge', 0.75);
        break;
      case 'charge':
        this.charge(world, dt);
        break;
      case 'dizzy':
        if (this.left <= 0) this.become('stroll', 0.3);
        break;
    }
  }

  private stroll(world: World, dt: number): void {
    this.walk(world, this.direction, dt);
    if (this.left > 0) return;

    const foe = world.nearestFoe(this, SIGHT);
    if (foe) {
      this.direction = foe.position.sub(this.position).unit;
      this.facing = this.direction;
      this.become('aim', 0.6);
    } else {
      this.direction = world.randomDirection();
      this.become('stroll', 0.8 + world.random());
    }
  }

  private charge(world: World, dt: number): void {
    const crashed = this.walk(world, this.direction, dt, CHARGE_SPEED);
    this.bump(world);
    if (crashed) this.become('dizzy', 1.6);
    else if (this.left <= 0) this.become('stroll', 0.9);
  }

  private become(mood: Mood, seconds: number): void {
    this.mood = mood;
    this.left = seconds;
  }

  protected override drawBody(ctx: CanvasRenderingContext2D): void {
    const r = this.radius;
    if (this.mood === 'aim') ctx.translate(Math.sin(this.age * 70) * 2, 0);

    ctx.fillStyle = this.tint(this.mood === 'aim' ? '#c05a3c' : '#93573f');
    ctx.beginPath();
    ctx.ellipse(0, -2, r * 1.1, r * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();

    const nose = this.facing.scale(r * 0.65);
    ctx.fillStyle = this.tint('#d9a184');
    ctx.beginPath();
    ctx.ellipse(nose.x, nose.y, r * 0.42, r * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#fff6df';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(nose.x + side * r * 0.45, nose.y + 2);
      ctx.lineTo(nose.x + side * r * 0.65, nose.y - 6);
      ctx.stroke();
    }

    if (this.mood === 'dizzy') {
      ctx.fillStyle = '#ffd66b';
      for (let i = 0; i < 3; i++) {
        const angle = this.age * 6 + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(Math.cos(angle) * r, -r * 1.3 + Math.sin(angle) * 4, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      this.drawEyes(ctx, r * 0.4, -r * 0.45, 2.4);
    }
  }
}
