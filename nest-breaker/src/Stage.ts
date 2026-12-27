import type { Controls } from './core/Controls.ts';
import { Vec } from './core/Vec.ts';
import { World } from './core/World.ts';
import { Archer } from './entities/Archer.ts';
import { Boar } from './entities/Boar.ts';
import { Nest } from './entities/Nest.ts';
import { Player } from './entities/Player.ts';
import { Slime } from './entities/Slime.ts';

export type Outcome = 'playing' | 'cleared' | 'failed';

/** 1 回分のゲーム。最初に誰をどこに置くかと、勝ち負けの条件だけを決める */
export class Stage {
  readonly world: World;
  readonly player: Player;
  private readonly nests: readonly Nest[];

  constructor(controls: Controls, random?: () => number) {
    this.world = new World(1400, 1000, random);
    this.player = new Player(new Vec(700, 500), controls);
    this.nests = [
      new Nest(new Vec(230, 220), (at) => new Slime(at), '#6fd0b4'),
      new Nest(new Vec(1170, 780), (at) => new Slime(at), '#6fd0b4'),
      new Nest(new Vec(1170, 220), (at) => new Boar(at), '#e07a55'),
      new Nest(new Vec(230, 780), (at) => new Archer(at), '#a493e6'),
    ];
    for (const entity of [this.player, ...this.nests]) this.world.spawn(entity);
  }

  get nestsLeft(): number {
    return this.nests.filter((nest) => nest.alive).length;
  }

  get outcome(): Outcome {
    if (!this.player.alive) return 'failed';
    return this.nestsLeft === 0 ? 'cleared' : 'playing';
  }
}
