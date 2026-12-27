import type { Controls } from './core/Controls.ts';
import { Vec } from './core/Vec.ts';

const ATTACK_KEYS = new Set(['Space', 'KeyJ', 'KeyZ']);
const MOVE_KEYS: Record<string, Vec> = {
  KeyW: new Vec(0, -1),
  ArrowUp: new Vec(0, -1),
  KeyS: new Vec(0, 1),
  ArrowDown: new Vec(0, 1),
  KeyA: new Vec(-1, 0),
  ArrowLeft: new Vec(-1, 0),
  KeyD: new Vec(1, 0),
  ArrowRight: new Vec(1, 0),
};
/** 指をこれだけ（px）動かすと全速力 */
const STICK_REACH = 44;

interface Stick {
  readonly pointerId: number;
  readonly origin: Vec;
  readonly tilt: Vec;
}

/**
 * キーボード・マウス・タッチを Controls に変換する。
 * タッチは、画面の左半分に触れたところがスティックになり、右半分が攻撃。
 */
export class Input implements Controls {
  private readonly keys = new Set<string>();
  private readonly attackPointers = new Set<number>();
  /** 押してすぐ離しても取りこぼさないように溜めておく */
  private attackQueued = false;
  private _stick: Stick | null = null;

  constructor(surface: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLButtonElement) return;
      if (!ATTACK_KEYS.has(e.code) && !(e.code in MOVE_KEYS)) return;
      e.preventDefault();
      if (!e.repeat && ATTACK_KEYS.has(e.code)) this.attackQueued = true;
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.reset());

    surface.addEventListener('contextmenu', (e) => e.preventDefault());
    surface.addEventListener('pointerdown', (e) => {
      surface.setPointerCapture(e.pointerId);
      const leftHalf = e.clientX < window.innerWidth / 2;
      if (e.pointerType !== 'mouse' && leftHalf && !this._stick) {
        this._stick = { pointerId: e.pointerId, origin: new Vec(e.clientX, e.clientY), tilt: Vec.ZERO };
      } else {
        this.attackPointers.add(e.pointerId);
        this.attackQueued = true;
      }
    });
    surface.addEventListener('pointermove', (e) => {
      if (this._stick?.pointerId !== e.pointerId) return;
      const drag = new Vec(e.clientX, e.clientY).sub(this._stick.origin).scale(1 / STICK_REACH);
      this._stick = { ...this._stick, tilt: drag.length > 1 ? drag.unit : drag };
    });
    const release = (e: PointerEvent) => {
      this.attackPointers.delete(e.pointerId);
      if (this._stick?.pointerId === e.pointerId) this._stick = null;
    };
    surface.addEventListener('pointerup', release);
    surface.addEventListener('pointercancel', release);
  }

  /** 画面に描くための、いまのスティックの状態 */
  get stick(): Stick | null {
    return this._stick;
  }

  get direction(): Vec {
    if (this._stick) return this._stick.tilt;
    let sum = Vec.ZERO;
    for (const key of this.keys) sum = sum.add(MOVE_KEYS[key] ?? Vec.ZERO);
    return sum.unit;
  }

  takeAttack(): boolean {
    const holding = this.attackPointers.size > 0 || [...this.keys].some((key) => ATTACK_KEYS.has(key));
    const attack = this.attackQueued || holding;
    this.attackQueued = false;
    return attack;
  }

  reset(): void {
    this.keys.clear();
    this.attackPointers.clear();
    this.attackQueued = false;
    this._stick = null;
  }
}
