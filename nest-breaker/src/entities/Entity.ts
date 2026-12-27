import type { Vec } from '../core/Vec.ts';
import type { World } from '../core/World.ts';

export type Team = 'hero' | 'monster' | 'neutral';

/** 攻撃が当たったことを相手に伝えるメッセージ */
export interface Hit {
  readonly from: Team;
  readonly damage: number;
  /** 吹き飛ばす速度 */
  readonly push: Vec;
}

/**
 * 世界にいるものすべての親。キャラも、矢も、斬撃も、落ちているハートもこれ。
 *
 * 他のエンティティとのやり取りは takeHit / heal を呼ぶだけ。呼ぶ側は相手の種類を調べず、
 * どう反応するかは受け取った側が決める。ここでの既定の反応は「何も起きない」。
 */
export abstract class Entity {
  private _alive = true;

  constructor(
    protected _position: Vec,
    readonly radius: number,
    readonly team: Team = 'neutral',
  ) {}

  get position(): Vec {
    return this._position;
  }

  get alive(): boolean {
    return this._alive;
  }

  /** 体があって、他のキャラと重なれないか */
  get solid(): boolean {
    return false;
  }

  /** dt 秒ぶん、自分で考えて動く */
  abstract tick(world: World, dt: number): void;

  /** 自分の位置を原点として自分を描く */
  protected abstract draw(ctx: CanvasRenderingContext2D): void;

  render(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.translate(this._position.x, this._position.y);
    this.draw(ctx);
    ctx.restore();
  }

  /** 攻撃を受ける。効いたら true */
  takeHit(_hit: Hit, _world: World): boolean {
    return false;
  }

  /** 回復を受ける。受け取ったら true */
  heal(_amount: number): boolean {
    return false;
  }

  isFoe(other: Entity): boolean {
    return this.team !== 'neutral' && other.team !== 'neutral' && this.team !== other.team;
  }

  overlaps(other: Entity): boolean {
    return this._position.distanceTo(other._position) < this.radius + other.radius;
  }

  /** 世界から去る。次に一覧が整理されるときに消える */
  protected vanish(): void {
    this._alive = false;
  }
}
