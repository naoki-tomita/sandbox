import { Vec } from '../core/Vec.ts';
import type { World } from '../core/World.ts';
import { Entity, type Hit, type Team } from './Entity.ts';
import { Puff } from './Puff.ts';

const STAGGER_SECONDS = 0.12;
const FLASH_SECONDS = 0.1;
/** 吹き飛びの勢いが弱まる速さ */
const KNOCKBACK_DAMPING = 9;

export interface CharacterSpec {
  readonly radius: number;
  readonly hp: number;
  readonly speed: number;
  /** 攻撃を受けたあと、次の攻撃を受けない秒数 */
  readonly guardSeconds: number;
}

/**
 * HP を持って自分で動くもの。操作キャラも敵もこれを継承する。
 *
 * tick の流れ（よろけ、吹き飛び、押し合い）は全員共通で、子クラスが書くのは think だけ。
 */
export abstract class Character extends Entity {
  readonly maxHp: number;
  protected readonly speed: number;
  protected facing = new Vec(0, 1);
  /** 生まれてからの秒数。アニメーションに使う */
  protected age = 0;
  /** 攻撃を受けない残り秒数 */
  protected guard = 0;

  private _hp: number;
  private readonly guardSeconds: number;
  private stagger = 0;
  private flash = 0;
  private knockback = Vec.ZERO;

  constructor(position: Vec, team: Team, spec: CharacterSpec) {
    super(position, spec.radius, team);
    this.maxHp = spec.hp;
    this._hp = spec.hp;
    this.speed = spec.speed;
    this.guardSeconds = spec.guardSeconds;
  }

  get hp(): number {
    return this._hp;
  }

  override get solid(): boolean {
    return true;
  }

  /** 何をするかを自分で決めて、実行する */
  protected abstract think(world: World, dt: number): void;

  /** 足元の影の上に体を描く */
  protected abstract drawBody(ctx: CanvasRenderingContext2D): void;

  override tick(world: World, dt: number): void {
    this.age += dt;
    this.guard = Math.max(0, this.guard - dt);
    this.flash = Math.max(0, this.flash - dt);

    if (this.stagger > 0) this.stagger -= dt;
    else this.think(world, dt);

    this.move(world, this.knockback.scale(dt));
    this.knockback = this.knockback.scale(Math.exp(-KNOCKBACK_DAMPING * dt));
    this.makeRoom(world);
  }

  override takeHit(hit: Hit, world: World): boolean {
    if (!this.alive || this.guard > 0 || hit.from === this.team) return false;

    this._hp = Math.max(0, this._hp - hit.damage);
    this.knockback = hit.push;
    this.guard = this.guardSeconds;
    this.stagger = STAGGER_SECONDS;
    this.flash = FLASH_SECONDS;

    if (this._hp === 0) {
      this.vanish();
      world.spawn(new Puff(this.position, this.radius));
      this.onDeath(world);
    }
    return true;
  }

  override heal(amount: number): boolean {
    if (!this.alive || this._hp === this.maxHp) return false;
    this._hp = Math.min(this.maxHp, this._hp + amount);
    return true;
  }

  /** 倒されたときにすること */
  protected onDeath(_world: World): void {}

  /** direction へ進む。地面の端にぶつかったら true */
  protected walk(world: World, direction: Vec, dt: number, speed = this.speed): boolean {
    if (direction.length === 0) return false;
    this.facing = direction.unit;
    return this.move(world, direction.scale(speed * dt));
  }

  /** 位置をずらす。地面の端にぶつかったら true */
  protected move(world: World, delta: Vec): boolean {
    const wanted = this._position.add(delta);
    this._position = world.clamp(wanted, this.radius);
    return this._position.distanceTo(wanted) > 0;
  }

  /** ダメージを受けた瞬間だけ白くなる色 */
  protected tint(color: string): string {
    return this.flash > 0 ? '#ffffff' : color;
  }

  protected override draw(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = 'rgba(20, 30, 28, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, this.radius * 0.8, this.radius * 0.95, this.radius * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    this.drawBody(ctx);
  }

  /** 体が重なった相手から、重なりの半分だけ離れる。残りの半分は相手が自分でよける */
  private makeRoom(world: World): void {
    for (const other of world.touching(this)) {
      if (!other.solid) continue;
      const gap = this._position.sub(other.position);
      const overlap = this.radius + other.radius - gap.length;
      const away = gap.length === 0 ? world.randomDirection() : gap.unit;
      this.move(world, away.scale(overlap / 2));
    }
  }
}
