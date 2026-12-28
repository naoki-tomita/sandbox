import { runJob, type Job, type JobResult } from '../worldgen/jobs.ts';
import type { WorldGenerator } from '../worldgen/WorldGenerator.ts';

/** 1 つの Worker に先に渡しておく仕事の数。多いと、移動したときに要らなくなった仕事が残る */
const QUEUE = 2;

export interface Pool {
  /** いま新しく受け付けられる仕事の数 */
  readonly free: number;
  run(job: Job, done: (result: JobResult) => void): void;
}

/** 生成の仕事を複数の Worker に割り振る */
export class GeneratorPool implements Pool {
  private readonly workers: { worker: Worker; busy: number }[] = [];
  private readonly waiting = new Map<number, { job: Job; done: (result: JobResult) => void; owner: { busy: number } }>();
  private nextId = 0;

  constructor(private readonly generator: WorldGenerator) {
    const count = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
    try {
      for (let i = 0; i < count; i++) {
        const worker = new Worker(new URL('./generatorWorker.ts', import.meta.url), { type: 'module' });
        const entry = { worker, busy: 0 };
        worker.onmessage = (e: MessageEvent<{ id: number; result: JobResult }>) => this.finish(e.data.id, e.data.result);
        worker.onerror = (e) => {
          console.error('生成 Worker が使えないため、メインスレッドで生成します', e.message);
          this.retire(entry);
        };
        worker.postMessage({ seed: generator.seed });
        this.workers.push(entry);
      }
    } catch (e) {
      console.error('生成 Worker を起動できないため、メインスレッドで生成します', e);
    }
  }

  get free(): number {
    if (!this.workers.length) return 1;
    return this.workers.reduce((n, w) => n + Math.max(0, QUEUE - w.busy), 0);
  }

  run(job: Job, done: (result: JobResult) => void): void {
    if (!this.workers.length) {
      done(runJob(this.generator, job));
      return;
    }
    const w = this.workers.reduce((a, b) => (b.busy < a.busy ? b : a));
    const id = this.nextId++;
    w.busy++;
    this.waiting.set(id, { job, done, owner: w });
    w.worker.postMessage({ id, job });
  }

  private finish(id: number, result: JobResult): void {
    const w = this.waiting.get(id);
    if (!w) return;
    this.waiting.delete(id);
    w.owner.busy--;
    w.done(result);
  }

  /** 壊れた Worker を外し、抱えていた仕事をやり直す */
  private retire(entry: { worker: Worker; busy: number }): void {
    const i = this.workers.indexOf(entry);
    if (i < 0) return;
    this.workers.splice(i, 1);
    entry.worker.terminate();
    for (const [id, w] of [...this.waiting]) {
      if (w.owner !== entry) continue;
      this.waiting.delete(id);
      this.run(w.job, w.done);
    }
  }
}

/** Worker を使わず、その場で実行する（テスト用） */
export class InlinePool implements Pool {
  readonly free = 8;

  constructor(private readonly generator: WorldGenerator) {}

  run(job: Job, done: (result: JobResult) => void): void {
    done(runJob(this.generator, job));
  }
}
