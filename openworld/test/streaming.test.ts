/** チャンクの読み込み・破棄と、当たり判定が地形に一致することを確認する */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config.ts';
import { Horses } from '../src/mount/Horses.ts';
import { initPhysics, Physics } from '../src/physics/Physics.ts';
import { ChunkManager } from '../src/world/ChunkManager.ts';
import { InlinePool } from '../src/world/GeneratorPool.ts';
import { Streamer, type Layer } from '../src/world/Streamer.ts';
import { TextureSet } from '../src/world/textureSet.ts';
import { LAYER_COUNT } from '../src/world/textures.ts';
import { World } from '../src/world/World.ts';
import type { Job, JobResult } from '../src/worldgen/jobs.ts';
import { parseSeed } from '../src/worldgen/seed.ts';

beforeAll(async () => {
  await initPhysics();
});

function setup() {
  const world = new World(parseSeed('1'));
  const physics = new Physics(1 / 60);
  const blank = new Uint8Array(256 * 256 * 4 * LAYER_COUNT);
  const textures = new TextureSet({ layers: blank, macro: blank.slice(0, 256 * 256 * 4), water: blank.slice(0, 256 * 256 * 4) }, 1);
  const streamer = new Streamer(new InlinePool(world.generator));
  const chunks = new ChunkManager(new THREE.Scene(), physics, world, textures, streamer);
  return { world, physics, streamer, chunks };
}

describe('Streamer', () => {
  /** 仕事を溜めておき、好きなときに終わらせるプール */
  function manualPool(free: number) {
    const jobs: { job: Job; done: (r: JobResult) => void }[] = [];
    return {
      jobs,
      get free() {
        return free - jobs.length;
      },
      run(job: Job, done: (r: JobResult) => void) {
        jobs.push({ job, done });
      },
    };
  }
  function layer(log: string[]): Layer<'chunk'> {
    return {
      kind: 'chunk', size: 10, radius: 25, weight: 1,
      job: (tx, tz) => ({ kind: 'chunk', tx, tz }),
      load: (tx, tz) => log.push(`+${tx},${tz}`),
      unload: (tx, tz) => log.push(`-${tx},${tz}`),
    };
  }

  it('近い順に頼み、届いたものから予算の範囲で加える', () => {
    const pool = manualPool(3);
    const log: string[] = [];
    const s = new Streamer(pool);
    s.addLayer(layer(log));
    s.update(5, 5, 2);
    expect(pool.jobs.length).toBe(3);
    expect(pool.jobs[0].job).toMatchObject({ tx: 0, tz: 0 });
    pool.jobs.splice(0).forEach((j) => j.done(null as never));
    s.update(5, 5, 2);
    expect(log.length).toBe(2);
    expect(log[0]).toBe('+0,0');
  });

  it('作っている間に離れたタイルは加えず、離れたタイルは捨てる', () => {
    const pool = manualPool(1000);
    const log: string[] = [];
    const s = new Streamer(pool);
    s.addLayer(layer(log));
    s.update(5, 5, 1000);
    const late = pool.jobs.splice(0);
    s.update(1005, 5, 1000);
    late.forEach((j) => j.done(null as never));
    s.update(1005, 5, 1000);
    expect(log).toEqual([]);
    pool.jobs.splice(0).forEach((j) => j.done(null as never));
    s.update(1005, 5, 1000);
    expect(s.missing).toBe(0);
    const loaded = log.length;
    s.update(-1000, 5, 1000);
    expect(log.filter((l) => l.startsWith('-')).length).toBe(loaded);
  });
});

describe('ChunkManager', () => {
  it('当たり判定の高さが、読み込み前後の heightAt と一致する（x/z の向きが正しい）', () => {
    const { world, physics, chunks } = setup();
    const { x: sx, z: sz } = world.generator.spawn();
    // 村の外の起伏のある場所
    const [x0, z0] = [sx + 300, sz + 300];
    chunks.updatePhysics(x0, z0);
    physics.step();
    let slope = 0;
    for (const [dx, dz] of [[-50, 20], [0, 0], [35, -45], [10, 55], [-20, -33]]) {
      const [x, z] = [x0 + dx, z0 + dz];
      const hit = physics.castRay({ x, y: 500, z }, { x: 0, y: -1, z: 0 }, 1000);
      expect(hit).not.toBeNull();
      const h = 500 - hit!;
      slope = Math.max(slope, Math.abs(world.heightAt(x0 + dz, z0 + dx) - h));
      // 木などに当たったときは高くなるので、地面より下でないことと、セル内の三角形分割の違いの範囲を確かめる
      expect(h - world.heightAt(x, z)).toBeGreaterThan(-0.3);
      if (h - world.heightAt(x, z) < 1) expect(Math.abs(h - world.heightAt(x, z))).toBeLessThan(0.3);
      expect(Math.abs(world.heightAt(x, z) - world.generator.height(x, z))).toBeLessThan(0.5);
    }
    expect(slope).toBeGreaterThan(1); // x と z を取り違えていれば気付ける地形であること
  });

  it('遠くへ移動すると古いチャンクと当たり判定が捨てられ、数が増え続けない', () => {
    const { physics, streamer, chunks } = setup();
    for (let i = 0; i < 40; i++) streamer.update(0, 0, 1000);
    const { loadedMeshes, loadedFar } = chunks;
    expect(streamer.missing).toBe(0);
    expect(loadedMeshes).toBeGreaterThan(90);
    chunks.updatePhysics(0, 0);
    const colliders = physics.world.colliders.len();
    for (let i = 0; i < 60; i++) streamer.update(-9000, 7000, 1000);
    chunks.updatePhysics(-9000, 7000);
    expect(streamer.missing).toBe(0);
    expect(Math.abs(chunks.loadedMeshes - loadedMeshes)).toBeLessThan(15);
    expect(Math.abs(chunks.loadedFar - loadedFar)).toBeLessThan(15);
    expect(chunks.loadedColliders).toBe(9);
    expect(physics.world.colliders.len()).toBeLessThan(colliders + 400);
  }, 30_000);
});

describe('Horses の出し入れ', () => {
  it('離れると消え、最後に乗った馬は残り、重複して出ない', () => {
    const { world, physics } = setup();
    const horses = new Horses(new THREE.Scene(), physics, world);
    const horse = (id: string, x: number) => ({ type: 'horse' as const, x, y: 0, z: 0, rotation: 0, scale: 1, id, props: {} });
    const bodies = physics.world.bodies.len();
    horses.spawn([horse('a', 0), horse('b', 10)]);
    horses.spawn([horse('a', 0)]);
    expect(horses.list.map((h) => h.id)).toEqual(['a', 'b']);
    const far = new THREE.Vector3(CONFIG.chunk.objectRadius + 5000, 0, 0);
    horses.despawn(new THREE.Vector3(), null);
    expect(horses.list.length).toBe(2);
    horses.despawn(far, horses.list[1]);
    expect(horses.list.map((h) => h.id)).toEqual(['b']);
    expect(physics.world.bodies.len()).toBe(bodies + 1);
  });
});
