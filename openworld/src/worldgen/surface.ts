/** 地表の種類。地形メッシュのテクスチャとプレビューの色に使う。 */
export const SURFACES = ['grass', 'forest', 'dirt', 'road', 'sand', 'rock', 'snow', 'riverbed'] as const;
export type Surface = (typeof SURFACES)[number];

export const SURFACE_INDEX: Record<Surface, number> = Object.fromEntries(
  SURFACES.map((s, i) => [s, i]),
) as Record<Surface, number>;

/** sRGB 0-255 */
export const SURFACE_COLORS: Record<Surface, [number, number, number]> = {
  grass: [104, 150, 64],
  forest: [66, 110, 48],
  dirt: [134, 108, 74],
  road: [168, 146, 108],
  sand: [214, 198, 150],
  rock: [122, 118, 112],
  snow: [236, 240, 245],
  riverbed: [110, 104, 84],
};
