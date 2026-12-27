import type { Controls } from '../src/core/Controls.ts';
import { Vec } from '../src/core/Vec.ts';
import { World } from '../src/core/World.ts';
import type { Entity } from '../src/entities/Entity.ts';

export const STEP = 1 / 60;

/** 台本どおりの操作 */
export class FakeControls implements Controls {
  direction = Vec.ZERO;
  attacking = false;

  takeAttack(): boolean {
    return this.attacking;
  }
}

/** 種を決めた乱数（mulberry32） */
export function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function worldWith(...entities: Entity[]): World {
  const world = new World(1000, 1000, seeded(1));
  for (const entity of entities) world.spawn(entity);
  world.tick(0);
  return world;
}

export function run(world: World, seconds: number): void {
  for (let i = 0; i < Math.round(seconds / STEP); i++) world.tick(STEP);
}

export function count(world: World, kind: abstract new (...args: never[]) => Entity): number {
  return world.entities.filter((e) => e instanceof kind).length;
}
