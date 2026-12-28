import type { Job, JobResults } from '../worldgen/jobs.ts';
import type { Pool } from './GeneratorPool.ts';

/** 読み込みの層。視点から radius 以内のタイルを読み込み、離れたら捨てる */
export interface Layer<K extends Job['kind'] = Job['kind']> {
  kind: K;
  /** タイルの一辺 (m) */
  size: number;
  /** タイルの中心がこの距離以内なら読み込む (m) */
  radius: number;
  /** 優先度。距離に掛ける係数で、小さいほど先に読み込む */
  weight: number;
  job(tx: number, tz: number): Extract<Job, { kind: K }>;
  load(tx: number, tz: number, result: JobResults[K]): void;
  unload(tx: number, tz: number): void;
}

interface Tile {
  tx: number;
  tz: number;
  state: 'pending' | 'ready' | 'loaded';
  result?: unknown;
}

/**
 * 視点の周りのタイルを、近い順に少しずつ生成させて読み込む。
 * 作るのは Worker、結果を場面に加えるのはメインスレッドで、1 フレームに加える数を抑えてカクつきを防ぐ。
 */
export class Streamer {
  private readonly layers: { layer: Layer; tiles: Map<string, Tile> }[] = [];
  /** まだ読み込めていないタイルの数（作成中を含む） */
  missing = Infinity;

  constructor(private readonly pool: Pool) {}

  addLayer<K extends Job['kind']>(layer: Layer<K>): void {
    this.layers.push({ layer: layer as unknown as Layer, tiles: new Map() });
  }

  /** @param budget 1 回に場面へ加えるタイル数の上限 */
  update(x: number, z: number, budget: number): void {
    const wanted: { priority: number; layer: Layer; tiles: Map<string, Tile>; tx: number; tz: number }[] = [];
    const ready: { priority: number; layer: Layer; tile: Tile }[] = [];
    this.missing = 0;
    for (const { layer, tiles } of this.layers) {
      const { size, radius } = layer;
      const distance = (tx: number, tz: number) => Math.hypot((tx + 0.5) * size - x, (tz + 0.5) * size - z);
      for (const [key, t] of tiles) {
        // 読み込む距離より少し遠くまで残す（境目を行き来しても作り直しにならない）
        if (distance(t.tx, t.tz) <= radius + size * 1.5) continue;
        if (t.state === 'loaded') layer.unload(t.tx, t.tz);
        tiles.delete(key);
      }
      for (let tz = Math.floor((z - radius) / size); tz * size <= z + radius; tz++) {
        for (let tx = Math.floor((x - radius) / size); tx * size <= x + radius; tx++) {
          const d = distance(tx, tz);
          if (d > radius) continue;
          const tile = tiles.get(`${tx},${tz}`);
          if (tile?.state === 'loaded') continue;
          this.missing++;
          const priority = d * layer.weight;
          if (!tile) wanted.push({ priority, layer, tiles, tx, tz });
          else if (tile.state === 'ready') ready.push({ priority, layer, tile });
        }
      }
    }
    if (this.pool.free > 0 && wanted.length) {
      wanted.sort((a, b) => a.priority - b.priority);
      for (const w of wanted) {
        if (this.pool.free <= 0) break;
        const tile: Tile = { tx: w.tx, tz: w.tz, state: 'pending' };
        w.tiles.set(`${w.tx},${w.tz}`, tile);
        // 待っている間に捨てられたタイルは、もう tiles から辿れないので無視される
        this.pool.run(w.layer.job(w.tx, w.tz), (result) => {
          tile.state = 'ready';
          tile.result = result;
        });
      }
    }
    ready.sort((a, b) => a.priority - b.priority);
    for (const { layer, tile } of ready.slice(0, budget)) {
      layer.load(tile.tx, tile.tz, tile.result as never);
      tile.result = undefined;
      tile.state = 'loaded';
      this.missing--;
    }
  }
}
