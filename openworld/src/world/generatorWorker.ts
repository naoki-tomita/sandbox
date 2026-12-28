/** ワールドの生成を別スレッドで行う。最初のメッセージでシードを受け取り、以後は仕事を順に処理する */
import { runJob, transferables, type Job } from '../worldgen/jobs.ts';
import { WorldGenerator } from '../worldgen/WorldGenerator.ts';

let gen: WorldGenerator;
self.onmessage = (e: MessageEvent<{ seed: number } | { id: number; job: Job }>) => {
  if ('seed' in e.data) {
    gen = new WorldGenerator(e.data.seed);
    return;
  }
  const { id, job } = e.data;
  const result = runJob(gen, job);
  (self as unknown as Worker).postMessage({ id, result }, transferables(result));
};
