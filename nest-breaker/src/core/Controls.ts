import type { Vec } from './Vec.ts';

/**
 * プレイヤーキャラが読み取る操作。
 * キーボードやタッチのことは知らなくてよいので、テストでは台本どおりの操作に差し替えられる。
 */
export interface Controls {
  /** 進みたい向き。長さは 0〜1 */
  readonly direction: Vec;
  /** 攻撃の指示が出ていれば true。溜まっていた指示は受け取ると消える */
  takeAttack(): boolean;
}
