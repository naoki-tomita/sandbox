import type { Vec } from '../core/Vec.ts';
import type { World } from '../core/World.ts';
import { Entity } from './Entity.ts';

const LIFE_SECONDS = 0.14;
const REACH = 26;
const RADIUS = 28;
const PUSH = 420;

/** 剣の一振り。振った人についていき、触れた相手に攻撃を 1 回ずつ伝えて、すぐ消える */
export class Slash extends Entity {
  private age = 0;
  private readonly alreadyHit = new Set<Entity>();

  constructor(
    private readonly owner: Entity,
    private readonly direction: Vec,
  ) {
    super(owner.position.add(direction.scale(REACH)), RADIUS);
  }

  override tick(world: World, dt: number): void {
    this.age += dt;
    if (this.age >= LIFE_SECONDS || !this.owner.alive) {
      this.vanish();
      return;
    }

    this._position = this.owner.position.add(this.direction.scale(REACH));
    const hit = { from: this.owner.team, damage: 1, push: this.direction.scale(PUSH) };
    for (const other of world.touching(this)) {
      if (this.alreadyHit.has(other)) continue;
      if (other.takeHit(hit, world)) this.alreadyHit.add(other);
    }
  }

  protected override draw(ctx: CanvasRenderingContext2D): void {
    const progress = this.age / LIFE_SECONDS;
    const sweep = this.direction.angle - 1.3 + progress * 1.3;
    ctx.strokeStyle = '#fffaf0';
    ctx.globalAlpha = 1 - progress * 0.6;
    ctx.lineWidth = 9 * (1 - progress * 0.5);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-this.direction.x * REACH, -this.direction.y * REACH, 44, sweep, sweep + 1.3);
    ctx.stroke();
  }
}
