import type { Entity } from '../entities/Entity.ts';
import { Vec } from './Vec.ts';

/**
 * エンティティが暮らす場所。
 *
 * 知っているのは「誰がいるか」と「どこまでが地面か」だけ。
 * プレイヤーや敵という区別はなく、全員に tick を配るだけで、動かし方には口を出さない。
 */
export class World {
  private residents: Entity[] = [];
  private newcomers: Entity[] = [];

  constructor(
    readonly width: number,
    readonly height: number,
    /** 0 以上 1 未満の乱数。テストで差し替えられるようにしている */
    readonly random: () => number = Math.random,
  ) {}

  get entities(): readonly Entity[] {
    return this.residents;
  }

  /** 加わるのは次の tick から。tick の途中で一覧が変わらないようにするため */
  spawn(entity: Entity): void {
    this.newcomers.push(entity);
  }

  tick(dt: number): void {
    this.settle();
    for (const entity of this.residents) {
      // 同じ tick の中で、先に動いた誰かに倒されていることがある
      if (entity.alive) entity.tick(this, dt);
    }
    this.settle();
  }

  render(ctx: CanvasRenderingContext2D): void {
    const backToFront = [...this.residents].sort((a, b) => a.position.y - b.position.y);
    for (const entity of backToFront) entity.render(ctx);
  }

  /** self に触れている相手 */
  touching(self: Entity): Entity[] {
    return this.residents.filter((e) => e !== self && e.alive && e.overlaps(self));
  }

  /** self から見える範囲で、いちばん近い敵対相手 */
  nearestFoe(self: Entity, sight: number): Entity | null {
    let nearest: Entity | null = null;
    let best = sight;
    for (const other of this.residents) {
      if (!other.alive || !self.isFoe(other)) continue;
      const distance = self.position.distanceTo(other.position);
      if (distance <= best) {
        best = distance;
        nearest = other;
      }
    }
    return nearest;
  }

  /** 地面からはみ出さない位置に直す */
  clamp(position: Vec, radius: number): Vec {
    return new Vec(
      Math.min(Math.max(position.x, radius), this.width - radius),
      Math.min(Math.max(position.y, radius), this.height - radius),
    );
  }

  contains(position: Vec): boolean {
    return position.x >= 0 && position.y >= 0 && position.x <= this.width && position.y <= this.height;
  }

  randomDirection(): Vec {
    return Vec.fromAngle(this.random() * Math.PI * 2);
  }

  private settle(): void {
    this.residents = [...this.residents, ...this.newcomers].filter((e) => e.alive);
    this.newcomers = [];
  }
}
