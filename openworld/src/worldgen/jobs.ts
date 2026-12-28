/** Worker に頼む生成の仕事。メインスレッドでもそのまま実行できる（テスト・Worker が使えない環境用） */
import type { PlacedObject } from './settlements.ts';
import { CHUNK_SIZE, type TerrainTile, type WorldGenerator } from './WorldGenerator.ts';

export type Job =
  /** 詳細チャンク */
  | { kind: 'chunk'; tx: number; tz: number }
  /** 配置物。chunks × chunks 個のチャンクをまとめて */
  | { kind: 'objects'; tx: number; tz: number; chunks: number }
  /** 遠景。一辺 size (m) を step (m) 間隔で */
  | { kind: 'far'; tx: number; tz: number; size: number; step: number };

export interface JobResults {
  chunk: TerrainTile;
  /** チャンクごとのリスト（行優先） */
  objects: PlacedObject[][];
  far: TerrainTile;
}
export type JobResult = JobResults[Job['kind']];

export function runJob(gen: WorldGenerator, job: Job): JobResult {
  switch (job.kind) {
    case 'chunk':
      return gen.chunk(job.tx, job.tz);
    case 'far':
      return gen.tile(job.tx * job.size, job.tz * job.size, job.size / job.step + 1, job.step);
    case 'objects': {
      const out: PlacedObject[][] = [];
      for (let z = 0; z < job.chunks; z++) for (let x = 0; x < job.chunks; x++) out.push(gen.objects(job.tx * job.chunks + x, job.tz * job.chunks + z));
      return out;
    }
  }
}

/** コピーせずに受け渡せるバッファ */
export function transferables(result: JobResult): ArrayBuffer[] {
  if (Array.isArray(result)) return [];
  return [result.heights, result.normals, result.splatA, result.splatB, result.tint, result.surface].map((a) => a.buffer as ArrayBuffer);
}

export const tileSize = (job: Job) => (job.kind === 'far' ? job.size : job.kind === 'objects' ? job.chunks * CHUNK_SIZE : CHUNK_SIZE);
