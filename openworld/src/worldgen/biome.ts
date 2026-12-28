import type { ObjectType } from './catalog.ts';
import { clamp, lerp, smoothstep } from './math.ts';
import type { Surface } from './surface.ts';

export const BIOMES = [
  'ocean', 'river', 'beach', 'plains', 'forest', 'taiga', 'snowfield', 'desert', 'savanna', 'mountain', 'snow_peak',
] as const;
export type Biome = (typeof BIOMES)[number];

export interface BiomeInfo {
  label: string;
  surface: Surface;
  /** 植生: 8m 四方に 1 回の抽選で、それぞれが生える確率（合計 1 以下） */
  plants: readonly (readonly [ObjectType, number])[];
}

export const BIOME_INFO: Record<Biome, BiomeInfo> = {
  ocean: { label: '海', surface: 'sand', plants: [] },
  river: { label: '川', surface: 'riverbed', plants: [] },
  beach: { label: '砂浜', surface: 'sand', plants: [['rock', 0.012]] },
  plains: { label: '草原', surface: 'grass', plants: [['oak', 0.022], ['bush', 0.035], ['rock', 0.01], ['boulder', 0.002]] },
  forest: { label: '森', surface: 'forest', plants: [['oak', 0.34], ['pine', 0.05], ['bush', 0.14], ['rock', 0.02]] },
  taiga: { label: '針葉樹林', surface: 'forest', plants: [['pine', 0.38], ['bush', 0.05], ['rock', 0.03], ['boulder', 0.008]] },
  snowfield: { label: '雪原', surface: 'snow', plants: [['snow_pine', 0.09], ['rock', 0.012], ['boulder', 0.004]] },
  desert: { label: '砂漠', surface: 'sand', plants: [['cactus', 0.035], ['rock', 0.018], ['boulder', 0.006]] },
  savanna: { label: 'サバンナ', surface: 'grass', plants: [['acacia', 0.035], ['bush', 0.05], ['rock', 0.012]] },
  mountain: { label: '山地', surface: 'rock', plants: [['pine', 0.05], ['rock', 0.06], ['boulder', 0.025]] },
  snow_peak: { label: '雪山', surface: 'snow', plants: [['rock', 0.02], ['boulder', 0.01]] },
};

/** 気温と湿度（おおよそ -1..1）、標高、内陸度からバイオームを決める */
export function pickBiome(height: number, inland: number, temperature: number, humidity: number): Biome {
  if (height < 0) return inland < 0 ? 'ocean' : 'river';
  if (height < 2.2 && inland < 0.05) return 'beach';
  // 高い所ほど寒い
  const t = temperature - Math.max(0, height - 40) * 0.0035;
  if (height > 85) return t < -0.32 ? 'snow_peak' : 'mountain';
  if (t < -0.29) return 'snowfield';
  if (t < -0.06) return humidity > -0.12 ? 'taiga' : 'plains';
  if (t > 0.22) return humidity < 0.02 ? 'desert' : humidity < 0.2 ? 'savanna' : 'forest';
  return humidity > 0.08 ? 'forest' : 'plains';
}

/**
 * 気候による草の色味（草・森の地表と、生えている草に掛ける係数）。
 * バイオームの境界で急に変わらないよう、気温と湿度から連続的に求める。
 */
export function grassTint(temperature: number, humidity: number): [number, number, number] {
  const dry = smoothstep(0.05, 0.3, temperature) * (1 - smoothstep(0.1, 0.35, humidity));
  const cold = smoothstep(-0.05, -0.35, temperature);
  const lush = clamp(humidity * 1.2, 0, 0.5);
  return [
    lerp(lerp(1 - lush * 0.3, 1.5, dry), 0.8, cold),
    lerp(lerp(1, 1.12, dry), 0.92, cold),
    lerp(lerp(1 - lush * 0.2, 0.85, dry), 1.2, cold),
  ];
}
