/**
 * 村・道・遺跡など、人が作ったものの配置。
 *
 * 無限の世界でも「どこに何があるか」を局所的に決められるよう、世界を大きな格子（セル）に区切り、
 * セルごとに独立した乱数で抽選する。1 つの地点を調べるのに必要なのは、そのセルと隣のセルだけ。
 */
import { hashSeed, mulberry32 } from '../core/random.ts';
import { pickBiome, type Biome } from './biome.ts';
import type { ObjectType } from './catalog.ts';
import { clamp, smoothstep } from './math.ts';
import { findRoad, type Road, type RoadSegment } from './roads.ts';
import type { Terrain } from './Terrain.ts';

/** 村の抽選をする格子の一辺 (m)。チャンクの一辺の倍数 */
export const VILLAGE_CELL = 1280;
/** 遺跡などの抽選をする格子の一辺 (m)。チャンクの一辺の倍数 */
export const LANDMARK_CELL = 640;
/** 村の平らな敷地の半径と、周囲の地形になじませ終わる半径 (m) */
export const VILLAGE_RADIUS = 72;
export const VILLAGE_EDGE = 150;
/** 道の索引の一辺 (m) */
const ROAD_TILE = 64;
export const ROAD_HALF_WIDTH = 2;
/** 道の脇を地形になじませる幅 (m) */
export const ROAD_FALLOFF = 11;

export interface PlacedObject {
  type: ObjectType;
  x: number;
  y: number;
  z: number;
  /** ラジアン。0 = +Z 向き */
  rotation: number;
  scale: number;
  id: string | null;
  props: Record<string, unknown>;
}

/** 高さが決まる前の配置物。level を省略すると地面に置く */
export type Placement = Omit<PlacedObject, 'y'> & { level?: number };

export interface Village {
  ci: number;
  cj: number;
  id: string;
  name: string;
  x: number;
  z: number;
  /** 敷地の高さ */
  height: number;
  biome: Biome;
}

export interface VillageLayout {
  placements: Placement[];
  /** 畑（回転なしの長方形）。[minX, minZ, maxX, maxZ] */
  field: [number, number, number, number] | null;
  /** 広場から出ていく道の方向 (ラジアン。0 = +Z) */
  exits: number[];
}

const NAME_HEAD = ['アス', 'ノル', 'リン', 'オス', 'ハイ', 'ソラ', 'エル', 'グラ', 'ミル', 'ベル', 'カル', 'トル', 'フェン', 'ロー', 'ヴェ', 'シル'];
const NAME_TAIL = ['テル', 'ン', 'デ', 'テン', 'ナ', 'ガルド', 'ヴィク', 'ハイム', 'ドール', 'メア', 'ストン', 'リア', 'ベック', 'フェル'];
const COATS = ['bay', 'chestnut', 'black', 'grey', 'dun'];

const angleDiff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

export class Settlements {
  private readonly villages = new Map<string, Village | null>();
  private readonly roads = new Map<string, Road | null>();
  private readonly roadIndex = new Map<string, Map<string, RoadSegment[]>>();
  private readonly layouts = new Map<string, VillageLayout>();
  private readonly landmarks = new Map<string, Placement[]>();

  constructor(private readonly terrain: Terrain) {}

  /** セル (ci, cj) の村。平らで乾いた場所が見つからなければ null */
  village(ci: number, cj: number): Village | null {
    const key = `${ci},${cj}`;
    let v = this.villages.get(key);
    if (v === undefined) this.villages.set(key, (v = this.placeVillage(ci, cj)));
    return v;
  }

  villageNear(x: number, z: number): Village | null {
    return this.village(Math.floor(x / VILLAGE_CELL), Math.floor(z / VILLAGE_CELL));
  }

  private placeVillage(ci: number, cj: number): Village | null {
    const rand = mulberry32(hashSeed(this.terrain.seed, 'village', ci, cj));
    if (rand() > 0.9) return null;
    // 造成の影響が隣のセルに及ばないよう、縁から離す
    const margin = VILLAGE_EDGE + 90;
    let best: { x: number; z: number; height: number; biome: Biome; range: number } | null = null;
    for (let i = 0; i < 24; i++) {
      const x = Math.round(ci * VILLAGE_CELL + margin + rand() * (VILLAGE_CELL - margin * 2));
      const z = Math.round(cj * VILLAGE_CELL + margin + rand() * (VILLAGE_CELL - margin * 2));
      const c = this.terrain.sample(x, z);
      if (c.height < 4 || c.height > 75) continue;
      const range = this.siteRange(x, z, c.height);
      if (range !== null && range < (best?.range ?? 32)) {
        best = { x, z, height: c.height, biome: pickBiome(c.height, c.inland, c.temperature, c.humidity), range };
      }
    }
    if (!best) return null;
    const pick = (list: string[]) => list[Math.floor(rand() * list.length)];
    const { x, z, height, biome } = best;
    return { ci, cj, id: `village_${ci}_${cj}`, name: `${pick(NAME_HEAD)}${pick(NAME_TAIL)}村`, x, z, height: Math.max(height, 4), biome };
  }

  /** 敷地候補の周囲の高低差。水辺に近すぎるなら null */
  private siteRange(x: number, z: number, h: number): number | null {
    let min = h;
    let max = h;
    for (const [r, n] of [[45, 8], [90, 12], [135, 16]]) {
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const c = this.terrain.sample(x + Math.sin(a) * r, z + Math.cos(a) * r);
        if (c.height < 2.5 || c.river < 45) return null;
        min = Math.min(min, c.height);
        max = Math.max(max, c.height);
      }
    }
    return max - min;
  }

  /** 右隣 (dir 0) または下隣 (dir 1) の村への道。どちらかの村が無い・海で隔てられているなら null */
  road(ci: number, cj: number, dir: 0 | 1): Road | null {
    const key = `${ci},${cj},${dir}`;
    let r = this.roads.get(key);
    if (r === undefined) {
      const a = this.village(ci, cj);
      const b = a && this.village(ci + (dir === 0 ? 1 : 0), cj + (dir === 1 ? 1 : 0));
      // 経路は 2 つのセルの中だけで探す（よそのセルに道がはみ出さない）
      const inset = 64;
      r =
        a && b
          ? findRoad(this.terrain, a, b, {
              minX: ci * VILLAGE_CELL + inset,
              minZ: cj * VILLAGE_CELL + inset,
              maxX: (ci + (dir === 0 ? 2 : 1)) * VILLAGE_CELL - inset,
              maxZ: (cj + (dir === 1 ? 2 : 1)) * VILLAGE_CELL - inset,
            })
          : null;
      this.roads.set(key, r);
    }
    return r;
  }

  /** セルを通る可能性のある道（自分から右と下、左と上から自分へ） */
  roadsThrough(ci: number, cj: number): Road[] {
    return [this.road(ci, cj, 0), this.road(ci, cj, 1), this.road(ci - 1, cj, 0), this.road(ci, cj - 1, 1)].filter((r) => r !== null);
  }

  /** (x, z) の近くを通る道の区間 */
  private segmentsNear(x: number, z: number): RoadSegment[] | undefined {
    const ci = Math.floor(x / VILLAGE_CELL);
    const cj = Math.floor(z / VILLAGE_CELL);
    const key = `${ci},${cj}`;
    let index = this.roadIndex.get(key);
    if (!index) {
      this.roadIndex.set(key, (index = new Map()));
      const pad = ROAD_HALF_WIDTH + ROAD_FALLOFF + 1;
      for (const road of this.roadsThrough(ci, cj)) {
        for (const s of road.segments) {
          const x1 = Math.floor((Math.max(s.ax, s.bx) + pad) / ROAD_TILE);
          const z1 = Math.floor((Math.max(s.az, s.bz) + pad) / ROAD_TILE);
          for (let tz = Math.floor((Math.min(s.az, s.bz) - pad) / ROAD_TILE); tz <= z1; tz++) {
            for (let tx = Math.floor((Math.min(s.ax, s.bx) - pad) / ROAD_TILE); tx <= x1; tx++) {
              const k = `${tx},${tz}`;
              const list = index.get(k);
              if (list) list.push(s);
              else index.set(k, [s]);
            }
          }
        }
      }
    }
    return index.size ? index.get(`${Math.floor(x / ROAD_TILE)},${Math.floor(z / ROAD_TILE)}`) : undefined;
  }

  /** 最寄りの道の中心線までの距離と、その造成後の高さ。近くに道がなければ null */
  roadAt(x: number, z: number): { distance: number; height: number } | null {
    const list = this.segmentsNear(x, z);
    if (!list) return null;
    let distance = Infinity;
    let sum = 0;
    let weight = 0;
    for (const s of list) {
      const dx = s.bx - s.ax;
      const dz = s.bz - s.az;
      const t = clamp(((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const d = Math.hypot(x - s.ax - dx * t, z - s.az - dz * t);
      distance = Math.min(distance, d);
      // 複数の区間・道が近いときは、近いものほど強く効く平均を取る（高さが急に切り替わらない）
      const w = 1 / (d * d + 0.05) ** 2;
      sum += (s.ay + (s.by - s.ay) * t) * w;
      weight += w;
    }
    return distance > ROAD_HALF_WIDTH + ROAD_FALLOFF ? null : { distance, height: sum / weight };
  }

  /** 自然の高さ h に、道と村の造成を加えた高さ */
  shape(x: number, z: number, h: number, road: { distance: number; height: number } | null, village: Village | null): number {
    if (road) {
      // 川岸では造成を弱めて、川床を埋めない
      const w = (1 - smoothstep(ROAD_HALF_WIDTH, ROAD_HALF_WIDTH + ROAD_FALLOFF, road.distance)) * smoothstep(-0.6, 0.9, h);
      h += (road.height - h) * w;
    }
    if (village) {
      const d = Math.hypot(x - village.x, z - village.z);
      if (d < VILLAGE_EDGE) h += (village.height - h) * (1 - smoothstep(VILLAGE_RADIUS, VILLAGE_EDGE, d));
    }
    return h;
  }

  /** 村の家などの並び。道が出ていく方向を空けて円周に並べる */
  layout(v: Village): VillageLayout {
    let l = this.layouts.get(v.id);
    if (!l) this.layouts.set(v.id, (l = this.buildLayout(v)));
    return l;
  }

  private buildLayout(v: Village): VillageLayout {
    const rand = mulberry32(hashSeed(this.terrain.seed, v.id, 'layout'));
    const placements: Placement[] = [];
    /** 広場の中心から見た方角 a・距離 r に置く。turn は広場を向く方向からのずれ */
    const put = (type: ObjectType, a: number, r: number, turn = 0, extra: Partial<Placement> = {}) => {
      placements.push({
        type,
        x: v.x + Math.sin(a) * r,
        z: v.z + Math.cos(a) * r,
        rotation: a + Math.PI + turn,
        scale: 1,
        id: null,
        props: {},
        ...extra,
      });
    };
    const exits = this.roadsThrough(v.ci, v.cj)
      .map((road) => {
        const from = road.from === v.id;
        if (!from && road.to !== v.id) return null;
        // 敷地の端あたりで道が向かう方角
        const pts = from ? road.points : [...road.points].reverse();
        const p = pts.find((q) => Math.hypot(q.x - v.x, q.z - v.z) > 45) ?? pts[pts.length - 1];
        return Math.atan2(p.x - v.x, p.z - v.z);
      })
      .filter((a) => a !== null);

    put('well', 0, 0, 0, { id: `${v.id}_well` });
    put('campfire', rand() * Math.PI * 2, 9);

    /** その方向・距離で幅 w の物を置いても道にかからないか */
    const clear = (a: number, r: number, w: number) => exits.every((e) => angleDiff(a, e) > Math.atan2(w / 2 + 3, r));
    const start = rand() * Math.PI * 2;
    const STABLE_R = 50;
    // 厩舎は道からいちばん遠い方角
    let stableA = start;
    let gap = -1;
    for (let k = 0; k < 24; k++) {
      const a = start + (k / 24) * Math.PI * 2;
      const g = exits.length ? Math.min(...exits.map((e) => angleDiff(a, e))) : Math.PI - k * 0.01;
      if (g > gap) {
        gap = g;
        stableA = a;
      }
    }
    put('stable', stableA, STABLE_R, 0, { id: `${v.id}_stable` });
    const horses = rand() < 0.5 ? 2 : 1;
    for (let k = 0; k < horses; k++) {
      const side = (k - (horses - 1) / 2) * 2.2;
      put('horse', stableA + side / (STABLE_R - 5.5), STABLE_R - 5.5, 0, {
        id: `${v.id}_horse_${k}`,
        props: { coat: COATS[Math.floor(rand() * COATS.length)] },
      });
    }

    let houses = 0;
    const house = (a: number, r: number) => {
      put('house', a, r, (rand() - 0.5) * 0.25, { id: `${v.id}_house_${houses++}` });
      const side = rand() < 0.5 ? 1 : -1;
      if (rand() < 0.7) put(rand() < 0.5 ? 'barrel' : 'crate', a + (side * 5.4) / r, r - 1.5, rand() * 3);
    };
    // 広場を囲む内側の輪
    for (let k = 0; k < 9; k++) {
      const a = start + (k / 9) * Math.PI * 2;
      if (!clear(a, 31, 10) || angleDiff(a, stableA) < 0.22) continue;
      if (rand() < 0.88) house(a, 31 + rand() * 3);
    }
    // 外側の輪。1 か所は畑にする
    let field: VillageLayout['field'] = null;
    for (let k = 0; k < 9; k++) {
      const a = start + ((k + 0.5) / 9) * Math.PI * 2;
      if (angleDiff(a, stableA) < 0.45) continue;
      if (!field && clear(a, 57, 30)) {
        const x = Math.round(v.x + Math.sin(a) * 58);
        const z = Math.round(v.z + Math.cos(a) * 58);
        field = [x - 10, z - 8, x + 10, z + 8];
        continue;
      }
      if (clear(a, 54, 10) && rand() < 0.5) house(a, 54 + rand() * 4);
    }
    if (field) {
      const [x0, z0, x1, z1] = field;
      const fence = (x: number, z: number, rotation: number) => placements.push({ type: 'fence', x, z, rotation, scale: 1, id: null, props: {} });
      for (let x = x0 + 2; x < x1; x += 4) {
        fence(x, z0, 0);
        fence(x, z1, 0);
      }
      // 広場の側に 1 枚ぶんの出入り口を空ける
      for (let z = z0 + 2; z < z1; z += 4) {
        const gate = Math.abs(z - (z0 + z1) / 2 - 2) < 0.1;
        if (!(gate && v.x < x0)) fence(x0, z, Math.PI / 2);
        if (!(gate && v.x >= x0)) fence(x1, z, Math.PI / 2);
      }
    }
    for (const e of exits) put('sign', e + 0.075, 66, Math.PI, { props: { text: v.name } });
    return { placements, field, exits };
  }

  /** セル (li, lj) の遺跡・野営地・見張り塔・灯台。必ずセルの内側に収まる */
  landmark(li: number, lj: number): Placement[] {
    const key = `${li},${lj}`;
    let l = this.landmarks.get(key);
    if (!l) this.landmarks.set(key, (l = this.buildLandmark(li, lj)));
    return l;
  }

  private buildLandmark(li: number, lj: number): Placement[] {
    const rand = mulberry32(hashSeed(this.terrain.seed, 'landmark', li, lj));
    if (rand() > 0.55) return [];
    const margin = 30;
    for (let i = 0; i < 6; i++) {
      const x = li * LANDMARK_CELL + margin + rand() * (LANDMARK_CELL - margin * 2);
      const z = lj * LANDMARK_CELL + margin + rand() * (LANDMARK_CELL - margin * 2);
      const kind = rand();
      const base = rand() * Math.PI * 2;
      const c = this.terrain.sample(x, z);
      if (c.height < 1.5 || c.height > 130) continue;
      const v = this.villageNear(x, z);
      if (v && Math.hypot(v.x - x, v.z - z) < VILLAGE_EDGE + 60) continue;
      if (this.roadAt(x, z)) continue;
      const slope = Math.max(...[0, 1, 2, 3].map((k) => Math.abs(this.terrain.sample(x + Math.sin((k * Math.PI) / 2) * 10, z + Math.cos((k * Math.PI) / 2) * 10).height - c.height)));
      if (slope > 3) continue;
      const out: Placement[] = [];
      const put = (type: ObjectType, a: number, r: number, rotation: number, scale = 1) => {
        const px = x + Math.sin(a) * r;
        const pz = z + Math.cos(a) * r;
        if (!this.roadAt(px, pz)) out.push({ type, x: px, z: pz, rotation, scale, id: null, props: {} });
      };
      if (c.inland > 0 && c.inland < 0.045 && kind < 0.6) {
        put('lighthouse', 0, 0, base);
      } else if (kind < 0.5) {
        // 石柱の輪と、崩れた壁
        const n = 6 + Math.floor(rand() * 4);
        for (let k = 0; k < n; k++) {
          const a = base + (k / n) * Math.PI * 2;
          if (rand() < 0.25) continue;
          put('ruin_pillar', a, 9, 0, 0.8 + rand() * 0.4);
        }
        for (let k = 0; k < 3; k++) {
          const a = base + rand() * Math.PI * 2;
          put('ruin_wall', a, 14 + rand() * 4, a + (rand() - 0.5) * 0.6);
        }
      } else if (kind < 0.8) {
        put('campfire', 0, 0, 0);
        const n = 1 + Math.floor(rand() * 3);
        for (let k = 0; k < n; k++) {
          const a = base + k * 1.7;
          put('tent', a, 5.5, a + Math.PI);
        }
        put('crate', base - 1, 3.5, rand() * 3);
        put('barrel', base - 1.3, 3.8, 0);
      } else {
        put('tower', 0, 0, base);
      }
      return out;
    }
    return [];
  }
}
