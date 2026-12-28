import { describe, expect, it } from 'vitest';
import { BIOME_INFO, BIOMES, pickBiome, type Biome } from '../src/worldgen/biome.ts';
import { runJob } from '../src/worldgen/jobs.ts';
import { parseSeed } from '../src/worldgen/seed.ts';
import { ROAD_HALF_WIDTH } from '../src/worldgen/settlements.ts';
import { SURFACES } from '../src/worldgen/surface.ts';
import { CHUNK_SIZE, CHUNK_VERTS, WorldGenerator } from '../src/worldgen/WorldGenerator.ts';

const SEED = parseSeed('1');
const N = CHUNK_VERTS;

/** 道のある村と、その道 */
function findRoad(gen: WorldGenerator, withBridge = false) {
  for (let cj = -4; cj <= 4; cj++) {
    for (let ci = -4; ci <= 4; ci++) {
      for (const dir of [0, 1] as const) {
        const r = gen.settlements.road(ci, cj, dir);
        if (r && (!withBridge || r.bridges.length)) return r;
      }
    }
  }
  throw new Error('道がない');
}

describe('無限のワールド生成', () => {
  it('同じシードなら、生成の順番によらず同じチャンクになる', () => {
    const a = new WorldGenerator(SEED);
    const b = new WorldGenerator(SEED);
    b.chunk(-40, 90);
    b.objects(7, 7);
    b.spawn();
    for (const [x, z] of [[0, 0], [9, 5], [-31, 12]]) {
      expect(b.chunk(x, z)).toEqual(a.chunk(x, z));
      expect(b.objects(x, z)).toEqual(a.objects(x, z));
    }
  });

  it('シードが違えば違う世界になる', () => {
    const a = new WorldGenerator(parseSeed('a')).chunk(0, 0).heights;
    const b = new WorldGenerator(parseSeed('b')).chunk(0, 0).heights;
    expect(a).not.toEqual(b);
  });

  it('隣り合うチャンクの境目が一致する（負の座標・遠く・村のセルの境目でも）', () => {
    const gen = new WorldGenerator(SEED);
    for (const [cx, cz] of [[0, 0], [-1, -1], [19, 19], [-21, 3], [5000, -7000]]) {
      const here = gen.chunk(cx, cz);
      const right = gen.chunk(cx + 1, cz);
      const down = gen.chunk(cx, cz + 1);
      for (let i = 0; i < N; i++) {
        const [a, b] = [i * N + N - 1, i * N];
        const [c, d] = [(N - 1) * N + i, i];
        expect(right.heights[b]).toBe(here.heights[a]);
        expect(down.heights[d]).toBe(here.heights[c]);
        for (let k = 0; k < 3; k++) expect(right.normals[b * 3 + k]).toBe(here.normals[a * 3 + k]);
        for (let k = 0; k < 4; k++) expect(down.splatA[d * 4 + k]).toBe(here.splatA[c * 4 + k]);
      }
    }
  });

  it('配置物は自分のチャンクの中に収まり、まとめて頼んでも同じ', () => {
    const gen = new WorldGenerator(SEED);
    const lists = runJob(gen, { kind: 'objects', tx: 2, tz: 1, chunks: 4 }) as ReturnType<typeof gen.objects>[];
    lists.forEach((list, i) => {
      const cx = 8 + (i % 4);
      const cz = 4 + Math.floor(i / 4);
      expect(list).toEqual(gen.objects(cx, cz));
      for (const o of list) {
        expect(Math.floor(o.x / CHUNK_SIZE)).toBe(cx);
        expect(Math.floor(o.z / CHUNK_SIZE)).toBe(cz);
      }
    });
  });

  it('遠景のタイルは詳細チャンクと同じ地形を粗く取ったもの', () => {
    const gen = new WorldGenerator(SEED);
    const far = gen.tile(512, 512, 33, 16);
    expect(far.heights[0]).toBe(gen.chunk(8, 8).heights[0]);
    expect(far.heights[1]).toBe(gen.chunk(8, 8).heights[8]);
  });

  it('広く見渡すとすべてのバイオームがある', () => {
    const gen = new WorldGenerator(SEED);
    const seen = new Set<Biome>();
    for (let z = -20000; z <= 20000; z += 200) {
      for (let x = -20000; x <= 20000; x += 200) {
        const c = gen.terrain.sample(x, z);
        seen.add(pickBiome(c.height, c.inland, c.temperature, c.humidity));
      }
    }
    expect([...seen].sort()).toEqual([...BIOMES].sort());
  });

  it('植生の確率の合計が抽選の上限を超えない', () => {
    for (const b of Object.values(BIOME_INFO)) expect(b.plants.reduce((s, [, p]) => s + p, 0)).toBeLessThanOrEqual(0.6);
  });
});

describe('村と道', () => {
  it('道は 2 つの村の中心を結び、地面は道の高さに造成されている', () => {
    const gen = new WorldGenerator(SEED);
    const road = findRoad(gen);
    const [a, b] = [road.points[0], road.points[road.points.length - 1]];
    expect(gen.settlements.villageNear(a.x, a.z)?.id).toBe(road.from);
    expect(gen.settlements.villageNear(b.x, b.z)?.id).toBe(road.to);
    for (const s of road.segments) {
      expect(gen.point(s.ax, s.az).road).toBeLessThan(0.01);
    }
  });

  it('道の上の地表は road、離れれば road でない', () => {
    const gen = new WorldGenerator(SEED);
    const s = findRoad(gen).segments[60];
    const len = Math.hypot(s.bx - s.ax, s.bz - s.az);
    const [nx, nz] = [-(s.bz - s.az) / len, (s.bx - s.ax) / len];
    expect(gen.point(s.ax + nx, s.az + nz).road).toBeLessThan(ROAD_HALF_WIDTH);
    expect(gen.point(s.ax + nx * 8, s.az + nz * 8).road).toBeGreaterThan(ROAD_HALF_WIDTH);
    const cx = Math.floor(s.ax / CHUNK_SIZE);
    const cz = Math.floor(s.az / CHUNK_SIZE);
    expect([...gen.chunk(cx, cz).surface].map((i) => SURFACES[i])).toContain('road');
  });

  it('川を渡る所には橋があり、橋の下は水のまま、床が途切れない', () => {
    const gen = new WorldGenerator(SEED);
    const road = findRoad(gen, true);
    const all = [];
    for (const b of road.bridges) {
      const objs = gen.objects(Math.floor(b.x / CHUNK_SIZE), Math.floor(b.z / CHUNK_SIZE));
      expect(objs.some((o) => o.type === 'bridge' && o.x === b.x && o.y === b.level)).toBe(true);
      for (let d = -8; d <= 8; d++) {
        const h = gen.height(b.x + Math.sin(b.rotation) * d, b.z + Math.cos(b.rotation) * d);
        expect(h).toBeLessThan(b.level);
        all.push(h);
      }
    }
    expect(Math.min(...all)).toBeLessThan(0);
  });

  it('村には厩舎があり、その前に馬がいる', () => {
    const gen = new WorldGenerator(SEED);
    let count = 0;
    for (let cj = -2; cj <= 2; cj++) {
      for (let ci = -2; ci <= 2; ci++) {
        const v = gen.settlements.village(ci, cj);
        if (!v) continue;
        count++;
        const { placements } = gen.settlements.layout(v);
        const stable = placements.find((p) => p.type === 'stable')!;
        const horses = placements.filter((p) => p.type === 'horse');
        expect(horses.length).toBeGreaterThan(0);
        for (const h of horses) expect(Math.hypot(h.x - stable.x, h.z - stable.z)).toBeLessThan(10);
        expect(placements.filter((p) => p.type === 'house').length).toBeGreaterThan(2);
      }
    }
    expect(count).toBeGreaterThan(3);
  });
});
