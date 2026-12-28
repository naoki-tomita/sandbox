/** いろいろなシードで破綻（道の水没・家の浮きなど）がないことを確認する。並列に走るよう 2 ファイルに分けている */
import { describe, expect, it } from 'vitest';
import { checkWorld } from '../src/worldgen/checks.ts';
import { parseSeed } from '../src/worldgen/seed.ts';
import { WorldGenerator } from '../src/worldgen/WorldGenerator.ts';

describe('いろいろなシードでの破綻の検出', () => {
  it.each(Array.from({ length: 10 }, (_, i) => `test-${i + 10}`))('シード %s', (seed) => {
    expect(checkWorld(new WorldGenerator(parseSeed(seed)), 2).warnings).toEqual([]);
  });
});
