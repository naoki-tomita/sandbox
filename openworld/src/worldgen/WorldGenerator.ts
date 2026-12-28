/**
 * シード値からワールドを作る入口。three / Rapier に依存しない純粋な計算で、
 * どのチャンクも単独で（隣のチャンクを生成せずに）作れて、隣り合うチャンクの境目は必ず一致する。
 */
import { hashSeed, mulberry32 } from '../core/random.ts';
import { BIOME_INFO, grassTint, pickBiome, type Biome } from './biome.ts';
import { CATALOG } from './catalog.ts';
import { clamp, smoothstep } from './math.ts';
import {
  LANDMARK_CELL,
  ROAD_HALF_WIDTH,
  Settlements,
  VILLAGE_CELL,
  VILLAGE_RADIUS,
  type PlacedObject,
  type Placement,
  type Village,
} from './settlements.ts';
import { SURFACE_INDEX, type Surface } from './surface.ts';
import { SEA_LEVEL, Terrain, type Column } from './Terrain.ts';

/** 1 チャンクの一辺 (m) と、詳細な地形の格子の間隔 (m) */
export const CHUNK_SIZE = 64;
export const CELL_SIZE = 2;
/** 1 チャンクの一辺の格子点の数 */
export const CHUNK_VERTS = CHUNK_SIZE / CELL_SIZE + 1;

/** 造成後の地点の情報 */
export interface Point extends Column {
  /** 最寄りの道の中心線までの距離 (m)。近くになければ Infinity */
  road: number;
  village: Village | null;
}

/** 地形の 1 区画。配列はすべて verts * verts（z が行、x が列） */
export interface TerrainTile {
  verts: number;
  /** 格子の間隔 (m) */
  step: number;
  heights: Float32Array;
  normals: Float32Array;
  /** 地表の重み。A = grass forest dirt（w は道の縁までの距離 m。道の中が正）、B = sand rock snow riverbed */
  splatA: Float32Array;
  splatB: Float32Array;
  /** 草の色味（rgb の係数） */
  tint: Float32Array;
  /** 最も近い格子点の地表（SURFACES の index） */
  surface: Uint8Array;
}

const KERNEL = [1, 2, 1, 2, 4, 2, 1, 2, 1].map((k) => k / 16);
/** 道の縁までの距離を記録する範囲 (m) */
const ROAD_RANGE = 12;
const PLANT_CELL = 8;

export class WorldGenerator {
  readonly terrain: Terrain;
  readonly settlements: Settlements;
  private readonly detail: (x: number, z: number) => number;

  constructor(readonly seed: number) {
    this.terrain = new Terrain(seed);
    this.settlements = new Settlements(this.terrain);
    // バイオームの境目を揺らす、波長の異なる正弦波の和（ノイズより軽い）
    const p = mulberry32(hashSeed(seed, 'edge'));
    const [a, b, c, d] = [p() * 6, p() * 6, p() * 6, p() * 6];
    this.detail = (x, z) => (Math.sin(x * 0.071 + Math.sin(z * 0.043 + a) * 2 + b) + Math.sin(z * 0.083 + Math.sin(x * 0.037 + c) * 2 + d)) * 0.5;
  }

  point(x: number, z: number): Point {
    const c = this.terrain.sample(x, z);
    const road = this.settlements.roadAt(x, z);
    const v = this.settlements.villageNear(x, z);
    return { ...c, height: this.settlements.shape(x, z, c.height, road, v), road: road?.distance ?? Infinity, village: v };
  }

  height(x: number, z: number): number {
    return this.point(x, z).height;
  }

  biomeOf(p: Point, x: number, z: number): Biome {
    const j = this.detail(x, z) * 0.018;
    return pickBiome(p.height + this.detail(z, x) * 0.5 * smoothstep(0, 2, p.height), p.inland, p.temperature + j, p.humidity + j);
  }

  biomeAt(x: number, z: number): Biome {
    return this.biomeOf(this.point(x, z), x, z);
  }

  /** 道を除いた地表 */
  private surfaceOf(p: Point, slope: number, x: number, z: number): Surface {
    if (p.height < -0.3) return p.inland < 0 ? 'sand' : 'riverbed';
    if (p.village) {
      const dx = x - p.village.x;
      const dz = z - p.village.z;
      if (Math.abs(dx) < VILLAGE_RADIUS && Math.abs(dz) < VILLAGE_RADIUS) {
        if (Math.hypot(dx, dz) + this.detail(x * 3, z * 3) * 2 < 16) return 'dirt';
        const f = this.settlements.layout(p.village).field;
        if (f && x >= f[0] + 1 && x <= f[2] - 1 && z >= f[1] + 1 && z <= f[3] - 1) return 'dirt';
      }
    }
    const biome = this.biomeOf(p, x, z);
    if (slope > 0.95) return 'rock';
    if (biome === 'snow_peak' && slope > 0.7) return 'rock';
    // 川や湖の岸
    if (p.height < 1 && biome !== 'snowfield') return p.inland < 0.05 ? 'sand' : 'riverbed';
    return BIOME_INFO[biome].surface;
  }

  /** (x0, z0) から step 間隔で verts × verts の地形を作る */
  tile(x0: number, z0: number, verts: number, step: number): TerrainTile {
    // 法線と地表のぼかしのため 1 つ外側（傾斜のためさらに 1 つ外側）まで計算する
    const m = verts + 4;
    const pts = new Array<Point>(m * m);
    for (let iz = 0, i = 0; iz < m; iz++) {
      for (let ix = 0; ix < m; ix++, i++) pts[i] = this.point(x0 + (ix - 2) * step, z0 + (iz - 2) * step);
    }
    const sm = verts + 2;
    const surfaces = new Uint8Array(sm * sm);
    const gradient = (i: number): [number, number] => [
      (pts[i + 1].height - pts[i - 1].height) / (2 * step),
      (pts[i + m].height - pts[i - m].height) / (2 * step),
    ];
    for (let iz = 0; iz < sm; iz++) {
      for (let ix = 0; ix < sm; ix++) {
        const i = (iz + 1) * m + ix + 1;
        const [gx, gz] = gradient(i);
        surfaces[iz * sm + ix] = SURFACE_INDEX[this.surfaceOf(pts[i], Math.hypot(gx, gz), x0 + (ix - 1) * step, z0 + (iz - 1) * step)];
      }
    }
    const n = verts * verts;
    const out: TerrainTile = {
      verts,
      step,
      heights: new Float32Array(n),
      normals: new Float32Array(n * 3),
      splatA: new Float32Array(n * 4),
      splatB: new Float32Array(n * 4),
      tint: new Float32Array(n * 3),
      surface: new Uint8Array(n),
    };
    for (let iz = 0, k = 0; iz < verts; iz++) {
      for (let ix = 0; ix < verts; ix++, k++) {
        const i = (iz + 2) * m + ix + 2;
        const p = pts[i];
        const [gx, gz] = gradient(i);
        const inv = 1 / Math.sqrt(gx * gx + 1 + gz * gz);
        out.heights[k] = p.height;
        out.normals[k * 3] = -gx * inv;
        out.normals[k * 3 + 1] = inv;
        out.normals[k * 3 + 2] = -gz * inv;
        out.tint.set(grassTint(p.temperature, p.humidity), k * 3);
        for (let dz = 0, kk = 0; dz < 3; dz++) {
          for (let dx = 0; dx < 3; dx++, kk++) {
            const s = surfaces[(iz + dz) * sm + ix + dx];
            (s < 4 ? out.splatA : out.splatB)[k * 4 + (s & 3)] += KERNEL[kk];
          }
        }
        out.splatA[k * 4 + SURFACE_INDEX.road] = clamp(ROAD_HALF_WIDTH - p.road, -ROAD_RANGE, ROAD_HALF_WIDTH);
        out.surface[k] = p.road < ROAD_HALF_WIDTH ? SURFACE_INDEX.road : surfaces[(iz + 1) * sm + ix + 1];
      }
    }
    return out;
  }

  /** 詳細チャンク */
  chunk(cx: number, cz: number): TerrainTile {
    return this.tile(cx * CHUNK_SIZE, cz * CHUNK_SIZE, CHUNK_VERTS, CELL_SIZE);
  }

  /** チャンクに属する配置物（建造物と植生） */
  objects(cx: number, cz: number): PlacedObject[] {
    const x0 = cx * CHUNK_SIZE;
    const z0 = cz * CHUNK_SIZE;
    const inside = (p: { x: number; z: number }) => p.x >= x0 && p.z >= z0 && p.x < x0 + CHUNK_SIZE && p.z < z0 + CHUNK_SIZE;
    const out: PlacedObject[] = [];
    const place = ({ level, ...o }: Placement) => out.push({ ...o, y: level ?? this.height(o.x, o.z) });

    const ci = Math.floor(x0 / VILLAGE_CELL);
    const cj = Math.floor(z0 / VILLAGE_CELL);
    const village = this.settlements.village(ci, cj);
    if (village) this.settlements.layout(village).placements.filter(inside).forEach(place);
    for (const road of this.settlements.roadsThrough(ci, cj)) {
      for (const b of road.bridges) {
        if (inside(b)) place({ type: 'bridge', x: b.x, z: b.z, rotation: b.rotation, level: b.level, scale: 1, id: null, props: {} });
      }
    }
    const landmark = this.settlements.landmark(Math.floor(x0 / LANDMARK_CELL), Math.floor(z0 / LANDMARK_CELL));
    landmark.filter(inside).forEach(place);

    // 植生: 8m 四方のマスごとに候補地を 1 つ選び、そのバイオームの確率表で何が生えるか決める
    const rand = mulberry32(hashSeed(this.seed, 'plants', cx, cz));
    for (let gz = 0; gz < CHUNK_SIZE; gz += PLANT_CELL) {
      for (let gx = 0; gx < CHUNK_SIZE; gx += PLANT_CELL) {
        const x = x0 + gx + rand() * PLANT_CELL;
        const z = z0 + gz + rand() * PLANT_CELL;
        const roll = rand();
        const rotation = rand() * Math.PI * 2;
        const scale = 0.75 + rand() * 0.55;
        if (roll > 0.6) continue; // どのバイオームでも合計は 0.6 未満
        if (village && Math.hypot(x - village.x, z - village.z) < VILLAGE_RADIUS + 6) continue;
        const p = this.point(x, z);
        if (p.height < SEA_LEVEL + 0.8) continue;
        let acc = 0;
        const type = BIOME_INFO[this.biomeOf(p, x, z)].plants.find(([, prob]) => (acc += prob) > roll)?.[0];
        if (!type) continue;
        const r = CATALOG[type].footprint * scale;
        if (p.road < ROAD_HALF_WIDTH + 1 + r) continue;
        if (landmark.some((l) => Math.hypot(l.x - x, l.z - z) < CATALOG[l.type].footprint * l.scale + r + 1)) continue;
        const slope = Math.hypot(this.height(x + 2, z) - p.height, this.height(x, z + 2) - p.height) / 2;
        const rocky = type === 'rock' || type === 'boulder';
        if (slope > (rocky ? 1 : 0.65)) continue;
        out.push({ type, x, y: p.height, z, rotation, scale, id: null, props: {} });
      }
    }
    return out;
  }

  /** 開始位置。原点に近い、道のつながった村の入口（村がなければ陸地） */
  spawn(): { x: number; z: number; facing: number } {
    let fallback: Village | null = null;
    for (let ring = 0; ring <= 8; ring++) {
      for (let cj = -ring; cj <= ring; cj++) {
        for (let ci = -ring; ci <= ring; ci++) {
          if (Math.max(Math.abs(ci), Math.abs(cj)) !== ring) continue;
          const v = this.settlements.village(ci, cj);
          if (!v) continue;
          const [exit] = this.settlements.layout(v).exits;
          if (exit === undefined) {
            fallback ??= v;
            continue;
          }
          return { x: v.x + Math.sin(exit) * 60, z: v.z + Math.cos(exit) * 60, facing: exit + Math.PI };
        }
      }
    }
    if (fallback) return { x: fallback.x, z: fallback.z + 14, facing: Math.PI };
    for (let r = 0; r < 40000; r += 50) {
      const x = Math.sin(r) * r;
      const z = Math.cos(r) * r;
      if (this.height(x, z) > 2) return { x, z, facing: 0 };
    }
    return { x: 0, z: 0, facing: 0 };
  }
}
