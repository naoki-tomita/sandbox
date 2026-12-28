import type { NoiseFunction2D } from 'simplex-noise';
import { hashSeed } from '../core/random.ts';
import { clamp, lerp, smoothMax, smoothstep, spline } from './math.ts';
import { fbm, makeNoise, ridged } from './noise.ts';

export const SEA_LEVEL = 0;

/** ある地点の自然の地形（村や道の造成をする前） */
export interface Column {
  height: number;
  /** 内陸度。0 が海岸線、負が海 */
  inland: number;
  temperature: number;
  humidity: number;
  /** 最も近い川の中心までのおおよその距離 (m)。遠ければ Infinity */
  river: number;
}

/** 内陸度 → 基本の標高。海溝 → 大陸棚 → 海岸 → 平野 → 高原 */
const CONTINENT = [
  [-0.7, -60], [-0.32, -34], [-0.12, -12], [0, 0.8], [0.05, 5], [0.22, 14], [0.7, 42],
] as const;

const CONTINENT_FBM = { scale: 3000, octaves: 5, persistence: 0.45, lacunarity: 2.1 };
const EROSION_FBM = { scale: 2400, octaves: 3, persistence: 0.45, lacunarity: 2 };
const HILL_FBM = { scale: 360, octaves: 5, persistence: 0.45, lacunarity: 2 };
const TEMP_FBM = { scale: 5200, octaves: 3, persistence: 0.35, lacunarity: 2.2 };
const HUMID_FBM = { scale: 1900, octaves: 3, persistence: 0.4, lacunarity: 2.2 };

/** 川のノイズの絶対値がこれを超える所は、川から十分遠いとみなす */
const RIVER_LIMIT = 0.45;

/**
 * 自然の地形。シード値だけから、どの座標でも独立に（隣のチャンクを見ずに）計算できる関数。
 * Minecraft と同じ考え方で、役割の違う低周波ノイズを組み合わせて高さと気候を決める:
 *   大陸度（海か陸か） / 侵食（平地か山地か） / 尾根 / 気温 / 湿度 / 川（ノイズが 0 になる線）
 * 水面は世界のどこでも SEA_LEVEL。川と湖は地形をそれより低く削ることで生まれる。
 */
export class Terrain {
  private readonly continent: NoiseFunction2D;
  private readonly erosion: NoiseFunction2D;
  private readonly ridge: NoiseFunction2D;
  private readonly hill: NoiseFunction2D;
  private readonly temp: NoiseFunction2D;
  private readonly humid: NoiseFunction2D;
  private readonly riverNoise: NoiseFunction2D;
  private readonly lake: NoiseFunction2D;

  constructor(readonly seed: number) {
    const noise = (name: string) => makeNoise(hashSeed(seed, name));
    this.continent = noise('continent');
    this.erosion = noise('erosion');
    this.ridge = noise('ridge');
    this.hill = noise('hill');
    this.temp = noise('temperature');
    this.humid = noise('humidity');
    this.riverNoise = noise('river');
    this.lake = noise('lake');
  }

  private riverValue(x: number, z: number): number {
    return this.riverNoise(x / 2300, z / 2300) + 0.22 * this.riverNoise(x / 520 + 31, z / 520 - 17);
  }

  /** 川の中心線（ノイズが 0 の等高線）までの距離 ≈ |値| / |勾配| */
  private riverDistance(x: number, z: number, v: number): number {
    if (Math.abs(v) > RIVER_LIMIT) return Infinity;
    const e = 6;
    const gx = (this.riverValue(x + e, z) - v) / e;
    const gz = (this.riverValue(x, z + e) - v) / e;
    return Math.abs(v) / Math.max(Math.hypot(gx, gz), 0.0004);
  }

  sample(x: number, z: number): Column {
    // 原点の近くは陸になりやすいよう少し底上げする
    const inland = fbm(this.continent, x, z, CONTINENT_FBM) + 0.17;
    const erosion = fbm(this.erosion, x, z, EROSION_FBM);
    const mountain = smoothstep(0.02, 0.42, erosion) * smoothstep(0.05, 0.28, inland);

    let h = spline(CONTINENT, inland);
    h += fbm(this.hill, x, z, HILL_FBM) * lerp(9, 30, smoothstep(-0.25, 0.3, erosion)) * smoothstep(-0.06, 0.1, inland);
    // 陸の低い所が海面を割って水たまりだらけにならないよう下限を付ける
    h = lerp(h, smoothMax(h, 3.2, 6), smoothstep(0.01, 0.07, inland));
    if (mountain > 0) h += ridged(this.ridge, x, z, 1300, 5) ** 2 * 270 * mountain;

    const lake = this.lake(x / 640, z / 640) + this.lake(x / 130 + 9, z / 130) * 0.09;
    if (lake > 0.72 && h > -5) h = lerp(h, -5, smoothstep(0.72, 0.86, lake) * (1 - smoothstep(0.1, 0.5, mountain)));

    let river = Infinity;
    if (h > -4) {
      const v = this.riverValue(x, z);
      river = this.riverDistance(x, z, v);
      const half = 8;
      const bank = half + 5;
      // 谷の幅は、両側の地形が高いほど広くする（崖にならないように）
      const valley = 35 + Math.min(Math.max(0, h) * 1.5, 260);
      if (river < bank + valley) {
        const r = river / half;
        const bed = river < half ? -2.6 * (1 - r * r) : 1.6 * smoothstep(half, bank, river);
        // 距離は近似なので、計算を打ち切る所（RIVER_LIMIT）までに必ず谷の影響が消えるようにする（断層を作らない）
        const k = Math.max(smoothstep(bank, bank + valley, river), smoothstep(RIVER_LIMIT * 0.4, RIVER_LIMIT, Math.abs(v)));
        if (h > bed) h = lerp(bed, h, k);
      }
    }
    return {
      height: h,
      inland,
      temperature: clamp(fbm(this.temp, x, z, TEMP_FBM) * 1.15 + 0.02, -1, 1),
      humidity: clamp(fbm(this.humid, x, z, HUMID_FBM) * 1.15, -1, 1),
      river,
    };
  }
}
