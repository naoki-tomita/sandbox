import { describe, expect, it } from 'vitest';
import type { Controls } from '../src/core/Controls.ts';
import { Vec } from '../src/core/Vec.ts';
import { Nest } from '../src/entities/Nest.ts';
import { Stage } from '../src/Stage.ts';
import { FakeControls, seeded, STEP } from './helpers.ts';

/** 近くの敵を優先しながら、巣へ向かって剣を振り続けるだけの操作 */
class SimpleBot implements Controls {
  stage: Stage | null = null;

  get direction(): Vec {
    if (!this.stage) return Vec.ZERO;
    const { world, player } = this.stage;
    const nests = world.entities
      .filter((e) => e instanceof Nest)
      .sort((a, b) => a.position.distanceTo(player.position) - b.position.distanceTo(player.position));
    const target = world.nearestFoe(player, 110) ?? nests[0];
    return target ? target.position.sub(player.position).unit : Vec.ZERO;
  }

  takeAttack(): boolean {
    return true;
  }
}

function play(seed: number): Stage {
  const bot = new SimpleBot();
  const stage = new Stage(bot, seeded(seed));
  bot.stage = stage;
  let ticks = 0;
  while (stage.outcome === 'playing' && ticks < 180 / STEP) {
    stage.world.tick(STEP);
    ticks++;
  }
  return stage;
}

describe('Stage', () => {
  it('巣をすべて壊すとクリア、プレイヤーが倒れると失敗', () => {
    const strike = { from: 'hero' as const, damage: 99, push: Vec.ZERO };
    const cleared = new Stage(new FakeControls(), seeded(1));
    cleared.world.tick(STEP);
    expect(cleared.outcome).toBe('playing');
    for (const e of cleared.world.entities) if (e instanceof Nest) e.takeHit(strike, cleared.world);
    expect(cleared.outcome).toBe('cleared');

    const failed = new Stage(new FakeControls(), seeded(1));
    failed.player.takeHit({ ...strike, from: 'monster' }, failed.world);
    expect(failed.outcome).toBe('failed');
  });

  it('途中で止まらず、必ず決着がつく', () => {
    const outcomes = Array.from({ length: 30 }, (_, seed) => play(seed).outcome);
    expect(outcomes).not.toContain('playing');
  });
});
