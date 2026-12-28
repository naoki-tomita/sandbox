/** 村と村を結ぶ道。自然の地形の上で経路を探し、川を渡る所には橋を架ける。 */
import type { Terrain } from './Terrain.ts';

export interface RoadPoint {
  x: number;
  y: number;
  z: number;
}

export interface RoadSegment {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
}

export interface BridgeSpan {
  x: number;
  z: number;
  /** 床の高さ */
  level: number;
  rotation: number;
}

export interface Road {
  from: string;
  to: string;
  points: RoadPoint[];
  /** 橋の部分を除いた、地面を造成して敷く区間 */
  segments: RoadSegment[];
  /** 橋（1 つ BRIDGE_LENGTH m） */
  bridges: BridgeSpan[];
}

interface End {
  id: string;
  x: number;
  z: number;
  height: number;
}

interface Bounds {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

/** 経路探索の格子の間隔 (m) */
const STEP = 32;
/** 道の点の間隔 (m) */
const SPACING = 4;
const BRIDGE_LENGTH = 16;
/** これより長く水の上を通る道は作らない */
const MAX_BRIDGES = 5;
/** 自然の高さがこれより低い所は水辺とみなして橋にする */
const WET = 1.1;
/** 道の最大の勾配 */
export const MAX_GRADE = 0.3;

/** 二分ヒープ（経路探索の優先度つきキュー） */
class Heap {
  private readonly items: [number, number][] = [];

  get size(): number {
    return this.items.length;
  }

  push(cost: number, node: number): void {
    const a = this.items;
    let i = a.length;
    a.push([cost, node]);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }

  pop(): number {
    const a = this.items;
    const top = a[0][1];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      for (let i = 0; ; ) {
        let c = i * 2 + 1;
        if (c >= a.length) break;
        if (c + 1 < a.length && a[c + 1][0] < a[c][0]) c++;
        if (a[i][0] <= a[c][0]) break;
        [a[c], a[i]] = [a[i], a[c]];
        i = c;
      }
    }
    return top;
  }
}

/** A* で通りやすい経路を探す（急な坂と水の上は高くつく） */
function route(terrain: Terrain, a: End, b: End, area: Bounds): { x: number; z: number }[] | null {
  const nx = Math.floor((area.maxX - area.minX) / STEP) + 1;
  const nz = Math.floor((area.maxZ - area.minZ) / STEP) + 1;
  const node = (e: End) => Math.round((e.z - area.minZ) / STEP) * nx + Math.round((e.x - area.minX) / STEP);
  const heights = new Float32Array(nx * nz).fill(NaN);
  const heightAt = (i: number) => {
    if (Number.isNaN(heights[i])) heights[i] = terrain.sample(area.minX + (i % nx) * STEP, area.minZ + Math.floor(i / nx) * STEP).height;
    return heights[i];
  };
  const start = node(a);
  const goal = node(b);
  const gx = goal % nx;
  const gz = Math.floor(goal / nx);
  const guess = (i: number) => Math.hypot((i % nx) - gx, Math.floor(i / nx) - gz) * STEP;
  const cost = new Float64Array(nx * nz).fill(Infinity);
  const prev = new Int32Array(nx * nz).fill(-1);
  const done = new Uint8Array(nx * nz);
  const open = new Heap();
  cost[start] = 0;
  open.push(guess(start), start);
  while (open.size) {
    const i = open.pop();
    if (i === goal) break;
    if (done[i]) continue;
    done[i] = 1;
    const ix = i % nx;
    const iz = Math.floor(i / nx);
    const h = heightAt(i);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const jx = ix + dx;
        const jz = iz + dz;
        if ((!dx && !dz) || jx < 0 || jz < 0 || jx >= nx || jz >= nz) continue;
        const j = jz * nx + jx;
        if (done[j]) continue;
        const hj = heightAt(j);
        const len = Math.hypot(dx, dz) * STEP;
        const grade = Math.abs(hj - h) / len;
        const mid = terrain.sample(area.minX + (ix + dx / 2) * STEP, area.minZ + (iz + dz / 2) * STEP).height;
        const wet = (hj < WET ? 4 : 0) + (mid < WET ? 4 : 0);
        const c = cost[i] + len * (1 + (grade * 7) ** 2 + wet);
        if (c < cost[j]) {
          cost[j] = c;
          prev[j] = i;
          open.push(c + guess(j), j);
        }
      }
    }
  }
  if (cost[goal] === Infinity) return null;
  const path: { x: number; z: number }[] = [];
  for (let i = goal; i !== -1; i = prev[i]) path.push({ x: area.minX + (i % nx) * STEP, z: area.minZ + Math.floor(i / nx) * STEP });
  path.reverse();
  path[0] = { x: a.x, z: a.z };
  path[path.length - 1] = { x: b.x, z: b.z };
  return path;
}

/** 格子の折れ線を滑らかな曲線にし、SPACING 間隔の点に取り直す */
function smoothPath(path: { x: number; z: number }[]): { x: number; z: number }[] {
  let pts = path;
  for (let k = 0; k < 3; k++) {
    pts = pts.map((p, i) =>
      i === 0 || i === pts.length - 1
        ? p
        : { x: (pts[i - 1].x + p.x * 2 + pts[i + 1].x) / 4, z: (pts[i - 1].z + p.z * 2 + pts[i + 1].z) / 4 },
    );
  }
  // Chaikin の角の切り落とし
  for (let k = 0; k < 3; k++) {
    const next = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i];
      const q = pts[i + 1];
      next.push({ x: p.x * 0.75 + q.x * 0.25, z: p.z * 0.75 + q.z * 0.25 }, { x: p.x * 0.25 + q.x * 0.75, z: p.z * 0.25 + q.z * 0.75 });
    }
    next.push(pts[pts.length - 1]);
    pts = next;
  }
  const out = [pts[0]];
  let left = SPACING;
  for (let i = 1; i < pts.length; i++) {
    let p = pts[i - 1];
    const q = pts[i];
    let d = Math.hypot(q.x - p.x, q.z - p.z);
    while (d >= left) {
      const t = left / d;
      p = { x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t };
      out.push(p);
      d -= left;
      left = SPACING;
    }
    left -= d;
  }
  out.push(pts[pts.length - 1]);
  return out;
}

interface Node {
  x: number;
  z: number;
  /** 自然の高さ */
  raw: number;
  /** 固定する高さ（村の敷地・橋のたもと） */
  fixed: number | null;
  /** この点から次の点までが橋 */
  bridge: boolean;
}

export function findRoad(terrain: Terrain, a: End, b: End, area: Bounds): Road | null {
  const path = route(terrain, a, b, area);
  if (!path) return null;
  const ends = [a, b];
  const nodes: Node[] = smoothPath(path).map((p) => {
    const near = ends.find((e) => Math.hypot(e.x - p.x, e.z - p.z) < 72);
    return { ...p, raw: terrain.sample(p.x, p.z).height, fixed: near ? near.height : null, bridge: false };
  });

  // 水を渡る区間を、まっすぐな橋に置き換える
  const bridges: BridgeSpan[] = [];
  const line: Node[] = [];
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].raw >= WET) {
      line.push(nodes[i]);
      continue;
    }
    // 途中に小さな中州があっても 1 本の橋にまとめる
    let j = i;
    for (let k = i; k < nodes.length && k <= j + 5; k++) if (nodes[k].raw < WET) j = k;
    const from = nodes[i - 1];
    const to = nodes[j + 1];
    if (!from || !to || from.fixed !== null || to.fixed !== null) return null;
    const len = Math.hypot(to.x - from.x, to.z - from.z);
    const count = Math.max(1, Math.ceil(len / BRIDGE_LENGTH));
    if (count > MAX_BRIDGES || len < 1) return null;
    const ux = (to.x - from.x) / len;
    const uz = (to.z - from.z) / len;
    const cx = (from.x + to.x) / 2;
    const cz = (from.z + to.z) / 2;
    const half = (count * BRIDGE_LENGTH) / 2;
    let level = 2.4;
    for (let d = -half; d <= half; d += 2) level = Math.max(level, terrain.sample(cx + ux * d, cz + uz * d).height + 0.5);
    for (let k = 0; k < count; k++) {
      const d = -half + BRIDGE_LENGTH * (k + 0.5);
      bridges.push({ x: cx + ux * d, z: cz + uz * d, level, rotation: Math.atan2(ux, uz) });
    }
    // 橋の両端より内側に入り込んだ点を取り除く
    const along = (n: { x: number; z: number }) => (n.x - cx) * ux + (n.z - cz) * uz;
    while (line.length && !line[line.length - 1].bridge && along(line[line.length - 1]) > -half - 2 && Math.hypot(line[line.length - 1].x - cx, line[line.length - 1].z - cz) < half + 12) {
      if (line[line.length - 1].fixed !== null) return null;
      line.pop();
    }
    // 取り付け道は床よりわずかに低くして、床板を突き抜けないようにする
    const end = (d: number, bridge: boolean): Node => ({ x: cx + ux * d, z: cz + uz * d, raw: level, fixed: level - 0.12, bridge });
    line.push(end(-half, true), end(half, false));
    i = j + 1;
    while (i < nodes.length - 1 && along(nodes[i]) < half + 2 && nodes[i].raw >= WET) i++;
    i--;
  }

  const y = profile(line);
  const points = line.map((n, i) => ({ x: n.x, y: y[i], z: n.z }));
  const segments: RoadSegment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    if (line[i].bridge) continue;
    const p = points[i];
    const q = points[i + 1];
    segments.push({ ax: p.x, ay: p.y, az: p.z, bx: q.x, by: q.y, bz: q.z });
  }
  return { from: a.id, to: b.id, points, segments, bridges };
}

/** 道の縦断。地形の凹凸をならし、固定点につなぎ、勾配を抑える */
function profile(line: Node[]): number[] {
  const n = line.length;
  let y = line.map((p) => p.fixed ?? p.raw);
  for (let pass = 0; pass < 14; pass++) {
    y = y.map((v, i) => line[i].fixed ?? (i === 0 || i === n - 1 ? v : (y[i - 1] + v * 2 + y[i + 1]) / 4));
  }
  const ds = line.map((p, i) => (i ? Math.hypot(p.x - line[i - 1].x, p.z - line[i - 1].z) : 0));
  // 固定点から離れるほど広がる「届く高さの範囲」に収めてから、上り下りを交互に抑える
  const lo = new Array<number>(n).fill(-Infinity);
  const hi = new Array<number>(n).fill(Infinity);
  const relax = (i: number, j: number, d: number) => {
    const f = line[i].fixed;
    lo[i] = f ?? Math.max(lo[i], (lo[j] ?? -Infinity) - MAX_GRADE * d);
    hi[i] = f ?? Math.min(hi[i], (hi[j] ?? Infinity) + MAX_GRADE * d);
  };
  for (let i = 0; i < n; i++) relax(i, i - 1, ds[i]);
  for (let i = n - 1; i >= 0; i--) relax(i, i + 1, ds[i + 1] ?? 0);
  const g = MAX_GRADE;
  y = y.map((v, i) => Math.min(Math.max(v, lo[i]), Math.max(lo[i], hi[i])));
  for (let i = 1; i < n; i++) if (line[i].fixed === null) y[i] = Math.min(y[i], y[i - 1] + g * ds[i]);
  for (let i = n - 2; i >= 0; i--) if (line[i].fixed === null) y[i] = Math.min(y[i], y[i + 1] + g * ds[i + 1]);
  return y;
}
