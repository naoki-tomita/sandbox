import type { Vec } from '../core/Vec.ts';
import type { World } from '../core/World.ts';
import { Character, type CharacterSpec } from './Character.ts';
import { Heart } from './Heart.ts';

const CONTACT_PUSH = 320;
const HEART_CHANCE = 0.25;

/** 敵の共通部分。どう動くかは、それぞれの think に書く */
export abstract class Monster extends Character {
  constructor(position: Vec, spec: Omit<CharacterSpec, 'guardSeconds'>) {
    super(position, 'monster', { ...spec, guardSeconds: 0.15 });
  }

  /** 触れている相手に体当たりする */
  protected bump(world: World): void {
    for (const other of world.touching(this)) {
      const push = other.position.sub(this.position).unit.scale(CONTACT_PUSH);
      other.takeHit({ from: this.team, damage: 1, push }, world);
    }
  }

  protected override onDeath(world: World): void {
    if (world.random() < HEART_CHANCE) world.spawn(new Heart(this.position));
  }

  protected drawEyes(ctx: CanvasRenderingContext2D, spread: number, y: number, size: number): void {
    ctx.fillStyle = '#22302f';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(this.facing.x * spread * 0.6 + side * spread, y + this.facing.y * 2, size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
