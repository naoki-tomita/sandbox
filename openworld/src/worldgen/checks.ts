/** 生成したワールドの破綻を検出する（npm run world:validate とテストで使う） */
import { hashSeed } from '../core/random.ts';
import { MAX_GRADE } from './roads.ts';
import { VILLAGE_CELL } from './settlements.ts';
import { CHUNK_SIZE, type WorldGenerator } from './WorldGenerator.ts';

/** 区間 a..b の中で変化が大きい側へ二分していき、残った段差を返す（急なだけの斜面なら 0 に近づく） */
function jump(f: (t: number) => number, a: number, b: number): number {
  let fa = f(a);
  let fb = f(b);
  for (let i = 0; i < 12; i++) {
    const m = (a + b) / 2;
    const fm = f(m);
    if (Math.abs(fm - fa) > Math.abs(fb - fm)) [b, fb] = [m, fm];
    else [a, fa] = [m, fm];
  }
  return Math.abs(fb - fa);
}

export interface WorldReport {
  warnings: string[];
  villages: number;
  roads: number;
  bridges: number;
}

/** 原点から村のセル radius 個ぶんの範囲を調べる */
export function checkWorld(gen: WorldGenerator, radius: number): WorldReport {
  const warnings: string[] = [];
  const at = (x: number, z: number) => `(${x.toFixed(0)}, ${z.toFixed(0)})`;
  const spawn = gen.spawn();
  if (gen.height(spawn.x, spawn.z) < 0.5) warnings.push(`開始位置 ${at(spawn.x, spawn.z)} が水辺`);

  const s = gen.settlements;
  let villages = 0;
  let roads = 0;
  let bridges = 0;
  for (let cj = -radius; cj <= radius; cj++) {
    for (let ci = -radius; ci <= radius; ci++) {
      const v = s.village(ci, cj);
      if (v) {
        villages++;
        for (const p of s.layout(v).placements) {
          const h = gen.height(p.x, p.z);
          if (Math.abs(h - v.height) > 0.6) warnings.push(`${v.name} の ${p.type} ${at(p.x, p.z)} が敷地の高さと ${(h - v.height).toFixed(1)}m ずれている`);
        }
      }
      for (const dir of [0, 1] as const) {
        const road = s.road(ci, cj, dir);
        if (!road) continue;
        roads++;
        bridges += road.bridges.length;
        for (const g of road.segments) {
          const len = Math.hypot(g.bx - g.ax, g.bz - g.az);
          if (len > 1 && Math.abs(g.by - g.ay) / len > MAX_GRADE * 1.6) warnings.push(`${road.from} → ${road.to} の道が急すぎる ${at(g.ax, g.az)}`);
        }
        for (const p of road.segments) {
          const x = (p.ax + p.bx) / 2;
          const z = (p.az + p.bz) / 2;
          if (gen.height(x, z) < 0.3) warnings.push(`${road.from} → ${road.to} の道が水没している ${at(x, z)}`);
        }
        for (const b of road.bridges) {
          if (gen.height(b.x, b.z) > b.level) warnings.push(`橋が地面に埋まっている ${at(b.x, b.z)}`);
        }
      }
    }
  }
  // 何本かの直線に沿って、地形の断層（高さの不連続）がないか調べる
  const reach = (radius + 0.5) * VILLAGE_CELL;
  for (let i = 0; i < 6; i++) {
    const c = ((i + 0.5) / 6) * 2 * reach - reach;
    for (const alongX of [true, false]) {
      let prev = NaN;
      for (let t = -reach; t < reach; t += 2) {
        const [x, z] = alongX ? [t, c] : [c, t];
        const h = gen.height(x, z);
        if (Math.abs(h - prev) > 3) {
          const gap = jump((u) => (alongX ? gen.height(u, c) : gen.height(c, u)), t - 2, t);
          if (gap > 1) warnings.push(`地形に断層がある ${at(x, z)}（${gap.toFixed(1)}m の段差）`);
        }
        prev = h;
      }
    }
  }
  // チャンクを抜き取りで調べる
  const span = ((radius * 2 + 1) * VILLAGE_CELL) / CHUNK_SIZE;
  for (let i = 0; i < 60; i++) {
    const cx = (hashSeed(gen.seed, 'cx', i) % span) - Math.floor(span / 2);
    const cz = (hashSeed(gen.seed, 'cz', i) % span) - Math.floor(span / 2);
    const tile = gen.chunk(cx, cz);
    if (tile.heights.some((h) => !Number.isFinite(h) || Math.abs(h) > 600)) warnings.push(`チャンク ${cx},${cz} の高さが異常`);
    for (const o of gen.objects(cx, cz)) {
      if (o.type !== 'bridge' && o.y < 0.2) warnings.push(`${o.type} ${at(o.x, o.z)} が水の中`);
    }
  }
  return { warnings, villages, roads, bridges };
}
