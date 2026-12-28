import { SURFACES, type Surface } from '../worldgen/surface.ts';
import type { PlacedObject } from '../worldgen/settlements.ts';
import { SEA_LEVEL } from '../worldgen/Terrain.ts';
import { CELL_SIZE, CHUNK_SIZE, CHUNK_VERTS, WorldGenerator, type TerrainTile } from '../worldgen/WorldGenerator.ts';

export const chunkKey = (cx: number, cz: number) => `${cx},${cz}`;

/** その場で作ったチャンクを覚えておく数 */
const EXTRA_LIMIT = 32;

/**
 * メインスレッドから見たワールド。Worker が作ったチャンクを溜めておき、地点の高さなどを答える。
 * 読み込まれていない場所を聞かれたら、生成関数を直接呼んで答える（どちらでも同じ世界になる）。
 */
export class World {
  readonly generator: WorldGenerator;
  /** 読み込み済みの詳細チャンク */
  private readonly chunks = new Map<string, TerrainTile>();
  /** 当たり判定のために急いで作ったチャンク */
  private readonly extra = new Map<string, TerrainTile>();
  /** 読み込み済みの配置物（チャンクごと） */
  private readonly objects = new Map<string, PlacedObject[]>();
  /** チャンクが増減するたびに変わる番号 */
  version = 0;

  constructor(readonly seed: number) {
    this.generator = new WorldGenerator(seed);
  }

  addChunk(cx: number, cz: number, tile: TerrainTile): void {
    const key = chunkKey(cx, cz);
    this.chunks.set(key, tile);
    this.extra.delete(key);
    this.version++;
  }

  removeChunk(cx: number, cz: number): void {
    this.chunks.delete(chunkKey(cx, cz));
    this.version++;
  }

  loadedChunk(cx: number, cz: number): TerrainTile | undefined {
    const key = chunkKey(cx, cz);
    return this.chunks.get(key) ?? this.extra.get(key);
  }

  /** チャンクを必ず返す。まだ読み込まれていなければその場で作る（当たり判定用） */
  requireChunk(cx: number, cz: number): TerrainTile {
    let tile = this.loadedChunk(cx, cz);
    if (!tile) {
      if (this.extra.size >= EXTRA_LIMIT) this.extra.delete(this.extra.keys().next().value!);
      this.extra.set(chunkKey(cx, cz), (tile = this.generator.chunk(cx, cz)));
      this.version++;
    }
    return tile;
  }

  setObjects(cx: number, cz: number, list: PlacedObject[] | null): void {
    if (list) this.objects.set(chunkKey(cx, cz), list);
    else this.objects.delete(chunkKey(cx, cz));
  }

  objectsIn(cx: number, cz: number): PlacedObject[] {
    return this.objects.get(chunkKey(cx, cz)) ?? this.generator.objects(cx, cz);
  }

  /** 地面の高さ（格子点の間は双線形補間） */
  heightAt(x: number, z: number): number {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const tile = this.loadedChunk(cx, cz);
    if (!tile) return this.generator.height(x, z);
    const fx = (x - cx * CHUNK_SIZE) / CELL_SIZE;
    const fz = (z - cz * CHUNK_SIZE) / CELL_SIZE;
    const ix = Math.min(CHUNK_VERTS - 2, Math.floor(fx));
    const iz = Math.min(CHUNK_VERTS - 2, Math.floor(fz));
    const tx = fx - ix;
    const tz = fz - iz;
    const h = tile.heights;
    const i = iz * CHUNK_VERTS + ix;
    return (h[i] * (1 - tx) + h[i + 1] * tx) * (1 - tz) + (h[i + CHUNK_VERTS] * (1 - tx) + h[i + CHUNK_VERTS + 1] * tx) * tz;
  }

  /** 水面の高さ。世界のどこでも同じ */
  waterLevelAt(_x: number, _z: number): number {
    return SEA_LEVEL;
  }

  /** 最も近い格子点の地表。読み込まれていなければ null */
  surfaceAt(x: number, z: number): Surface | null {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const tile = this.loadedChunk(cx, cz);
    if (!tile) return null;
    const ix = Math.round((x - cx * CHUNK_SIZE) / CELL_SIZE);
    const iz = Math.round((z - cz * CHUNK_SIZE) / CELL_SIZE);
    return SURFACES[tile.surface[iz * CHUNK_VERTS + ix]];
  }
}
