/**
 * npm run world:preview — ワールドの俯瞰画像を preview/ に出力する。
 *
 *   npm run world:preview                                   開始位置を中心に 6km 四方
 *   npm run world:preview -- --seed 12345 --at 0,0 --size 2000   中心と一辺の長さ (m) を指定
 *   オプション: --width 1024（出力幅 px） --out path.png  --biome（地表の代わりにバイオームで色分け）
 *
 * 画像の向き: 右へ +x、下へ +z。目盛りの数字はワールド座標 (m)。
 * 陰影 = 北西からの光、細い等高線 = 10m ごと、太い等高線 = 50m ごと。
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PNG } from 'pngjs';
import { BIOME_INFO, grassTint, type Biome } from '../src/worldgen/biome.ts';
import { CATALOG } from '../src/worldgen/catalog.ts';
import { parseSeed } from '../src/worldgen/seed.ts';
import { ROAD_HALF_WIDTH } from '../src/worldgen/settlements.ts';
import { SURFACE_COLORS } from '../src/worldgen/surface.ts';
import { SEA_LEVEL } from '../src/worldgen/Terrain.ts';
import { CHUNK_SIZE, WorldGenerator } from '../src/worldgen/WorldGenerator.ts';

/** 自然物（小さな点で描く） */
const PLANTS = new Set(Object.values(BIOME_INFO).flatMap((b) => b.plants.map(([t]) => t)));

type RGB = [number, number, number];

// 3x5 ビットマップフォント（座標ラベル用）
const FONT: Record<string, string> = {
  '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111',
  '4': '101101111001001', '5': '111100111001111', '6': '111100111101111', '7': '111001010010010',
  '8': '111101111101111', '9': '111101111001111', '-': '000000111000000', 'x': '000101010101000',
  'z': '000111010100111',
};

const BIOME_COLORS: Record<Biome, RGB> = {
  ocean: [40, 80, 150], river: [60, 130, 190], beach: [235, 220, 160], plains: [140, 190, 90], forest: [50, 120, 50], taiga: [40, 100, 90],
  snowfield: [235, 240, 250], desert: [230, 190, 100], savanna: [180, 170, 70], mountain: [130, 125, 120], snow_peak: [200, 210, 230],
};

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function main(): void {
  const gen = new WorldGenerator(parseSeed(arg('seed') ?? '1'));
  const spawn = gen.spawn();
  const [cx, cz] = arg('at')?.split(',').map(Number) ?? [spawn.x, spawn.z];
  const size = Number(arg('size') ?? 6000);
  const byBiome = process.argv.includes('--biome');
  const bounds = { minX: cx - size / 2, minZ: cz - size / 2, maxX: cx + size / 2, maxZ: cz + size / 2 };

  const spanX = bounds.maxX - bounds.minX;
  const spanZ = bounds.maxZ - bounds.minZ;
  const mapW = Number(arg('width') ?? 1024);
  const mpp = spanX / mapW; // meters per pixel
  const mapH = Math.round(spanZ / mpp);
  const M = 22; // 目盛り用の余白
  const png = new PNG({ width: mapW + M, height: mapH + M });

  const set = (px: number, py: number, c: RGB, a = 1) => {
    if (px < 0 || py < 0 || px >= png.width || py >= png.height) return;
    const i = (py * png.width + px) * 4;
    png.data[i] = png.data[i] * (1 - a) + c[0] * a;
    png.data[i + 1] = png.data[i + 1] * (1 - a) + c[1] * a;
    png.data[i + 2] = png.data[i + 2] * (1 - a) + c[2] * a;
    png.data[i + 3] = 255;
  };
  const text = (s: string, px: number, py: number, c: RGB) => {
    [...s].forEach((ch, k) => {
      const g = FONT[ch];
      if (!g) return;
      for (let j = 0; j < 15; j++) if (g[j] === '1') set(px + k * 4 + (j % 3), py + Math.floor(j / 3), c);
    });
  };

  // 背景（余白）
  for (let py = 0; py < png.height; py++) for (let px = 0; px < png.width; px++) set(px, py, [250, 250, 250]);

  const toWorld = (px: number, py: number): [number, number] => [bounds.minX + (px + 0.5) * mpp, bounds.minZ + (py + 0.5) * mpp];
  const heights = new Float32Array(mapW * mapH);
  const colors: RGB[] = [];
  for (let py = 0; py < mapH; py++) {
    for (let px = 0; px < mapW; px++) {
      const [x, z] = toWorld(px, py);
      const p = gen.point(x, z);
      heights[py * mapW + px] = p.height;
      const biome = gen.biomeOf(p, x, z);
      const surface = p.road < Math.max(ROAD_HALF_WIDTH, mpp * 0.8) ? 'road' : BIOME_INFO[biome].surface;
      const base = byBiome && surface !== 'road' ? BIOME_COLORS[biome] : SURFACE_COLORS[surface];
      const tint = !byBiome && (surface === 'grass' || surface === 'forest') ? grassTint(p.temperature, p.humidity) : [1, 1, 1];
      colors.push(base.map((v, k) => v * tint[k]) as RGB);
    }
  }
  const light = [-0.5, 0.7, -0.5];
  const ll = Math.hypot(...light);
  const hAt = (px: number, py: number) => heights[Math.max(0, Math.min(mapH - 1, py)) * mapW + Math.max(0, Math.min(mapW - 1, px))];
  for (let py = 0; py < mapH; py++) {
    for (let px = 0; px < mapW; px++) {
      const h = heights[py * mapW + px];
      // 陰影
      const gx = (hAt(px + 1, py) - hAt(px - 1, py)) / (2 * mpp);
      const gz = (hAt(px, py + 1) - hAt(px, py - 1)) / (2 * mpp);
      const nl = Math.hypot(gx, 1, gz);
      const shade = Math.max(0.25, (-gx * light[0] + light[1] - gz * light[2]) / (nl * ll));
      let c = colors[py * mapW + px].map((v) => Math.min(255, v * (0.35 + 0.9 * shade))) as RGB;
      // 等高線
      const hr = px + 1 < mapW ? heights[py * mapW + px + 1] : h;
      const hd = py + 1 < mapH ? heights[(py + 1) * mapW + px] : h;
      const crosses = (step: number) => Math.floor(h / step) !== Math.floor(hr / step) || Math.floor(h / step) !== Math.floor(hd / step);
      if (crosses(50)) c = c.map((v) => v * 0.55) as RGB;
      else if (crosses(10)) c = c.map((v) => v * 0.82) as RGB;
      // 水
      if (SEA_LEVEL > h) {
        const depth = Math.min(1, (SEA_LEVEL - h) / 12);
        const water: RGB = [60 - depth * 30, 130 - depth * 50, 190 - depth * 40];
        c = c.map((v, k) => v * 0.15 + water[k] * 0.85) as RGB;
      }
      set(px + M, py + M, c);
    }
  }

  // グリッドと目盛り
  const step = [32, 64, 128, 256, 512, 1024, 2048].find((s) => s / mpp >= 90) ?? 4096;
  for (let gx = Math.ceil(bounds.minX / step) * step; gx <= bounds.maxX; gx += step) {
    const px = Math.round((gx - bounds.minX) / mpp);
    for (let py = 0; py < mapH; py++) set(px + M, py + M, [255, 255, 255], 0.35);
    text(String(gx), px + M - 6, 3, [40, 40, 40]);
  }
  for (let gz = Math.ceil(bounds.minZ / step) * step; gz <= bounds.maxZ; gz += step) {
    const py = Math.round((gz - bounds.minZ) / mpp);
    for (let px = 0; px < mapW; px++) set(px + M, py + M, [255, 255, 255], 0.35);
    text(String(gz), 1, py + M + 7, [40, 40, 40]);
  }
  text('x', M + mapW - 12, 12, [200, 0, 0]);
  text('z', 3, M + mapH - 8, [200, 0, 0]);

  // オブジェクト
  const toPx = (x: number, z: number): [number, number] => [
    Math.round((x - bounds.minX) / mpp) + M,
    Math.round((z - bounds.minZ) / mpp) + M,
  ];
  const disc = (cx: number, cy: number, r: number, c: RGB, a = 1) => {
    const rr = Math.max(0.5, r);
    for (let dy = -Math.ceil(rr); dy <= Math.ceil(rr); dy++) {
      for (let dx = -Math.ceil(rr); dx <= Math.ceil(rr); dx++) if (dx * dx + dy * dy <= rr * rr) set(cx + dx, cy + dy, c, a);
    }
  };
  /** 中心 (cx, cy)、幅 w（ローカル X）・奥行き d（ローカル Z）、向き rot の長方形 */
  const rect = (cx: number, cy: number, w: number, d: number, rot: number, c: RGB) => {
    const r = Math.ceil(Math.hypot(w, d) / 2);
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        // ワールドの (dx, dz) をローカルへ（rotation は +Z を +X 側へ回す向き）
        const lx = dx * cos - dy * sin;
        const lz = dx * sin + dy * cos;
        if (Math.abs(lx) <= w / 2 && Math.abs(lz) <= d / 2) set(cx + dx, cy + dy, c);
      }
    }
  };
  const minCx = Math.floor(bounds.minX / CHUNK_SIZE);
  const minCz = Math.floor(bounds.minZ / CHUNK_SIZE);
  const objects = [];
  for (let z = minCz; z * CHUNK_SIZE < bounds.maxZ; z++) for (let x = minCx; x * CHUNK_SIZE < bounds.maxX; x++) objects.push(...gen.objects(x, z));
  for (const o of objects) {
    if (o.x < bounds.minX || o.z < bounds.minZ || o.x > bounds.maxX || o.z > bounds.maxZ) continue;
    const [px, py] = toPx(o.x, o.z);
    const info = CATALOG[o.type];
    if (PLANTS.has(o.type)) {
      disc(px, py, Math.max(0.8, (info.footprint * o.scale * 0.6) / mpp), info.previewColor, 0.8);
    } else if (info.collider.kind === 'box' && (info.collider.size[0] * o.scale) / mpp >= 3) {
      // 箱型のもの（家・橋・桟橋など）は向き付きの長方形で描く
      const [w, , d] = info.collider.size.map((v) => (v * o.scale) / mpp);
      rect(px, py, w + 2, d + 2, o.rotation, [0, 0, 0]);
      rect(px, py, w, d, o.rotation, info.previewColor);
    } else {
      const r = Math.max(2.5, (info.footprint * o.scale) / mpp);
      disc(px, py, r + 1, [0, 0, 0]);
      disc(px, py, r, info.previewColor);
    }
  }
  // スポーン（白い十字）
  const [sx, sy] = toPx(spawn.x, spawn.z);
  for (let k = -7; k <= 7; k++) {
    for (const o of [-1, 0, 1]) {
      set(sx + k, sy + o, [0, 0, 0]);
      set(sx + o, sy + k, [0, 0, 0]);
    }
  }
  for (let k = -6; k <= 6; k++) {
    set(sx + k, sy, [255, 255, 255]);
    set(sx, sy + k, [255, 255, 255]);
  }

  const out = arg('out') ?? join(import.meta.dirname, '..', 'preview', 'world.png');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, PNG.sync.write(png));
  console.log(`${out} (${png.width}x${png.height}, 1px = ${mpp.toFixed(2)}m, 範囲 x ${bounds.minX.toFixed(0)}..${bounds.maxX.toFixed(0)} z ${bounds.minZ.toFixed(0)}..${bounds.maxZ.toFixed(0)})`);
}

main();
