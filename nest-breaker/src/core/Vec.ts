/** 2次元ベクトル。書き換えず、計算のたびに新しい値を返す。 */
export class Vec {
  static readonly ZERO = new Vec(0, 0);

  constructor(
    readonly x: number,
    readonly y: number,
  ) {}

  static fromAngle(radians: number): Vec {
    return new Vec(Math.cos(radians), Math.sin(radians));
  }

  get length(): number {
    return Math.hypot(this.x, this.y);
  }

  get angle(): number {
    return Math.atan2(this.y, this.x);
  }

  /** 同じ向きで長さ 1。ゼロベクトルはゼロのまま */
  get unit(): Vec {
    const length = this.length;
    return length === 0 ? Vec.ZERO : this.scale(1 / length);
  }

  add(other: Vec): Vec {
    return new Vec(this.x + other.x, this.y + other.y);
  }

  sub(other: Vec): Vec {
    return new Vec(this.x - other.x, this.y - other.y);
  }

  scale(factor: number): Vec {
    return new Vec(this.x * factor, this.y * factor);
  }

  distanceTo(other: Vec): number {
    return this.sub(other).length;
  }
}
