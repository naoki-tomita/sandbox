import { describe, expect, it } from 'vitest';
import { Vec } from '../src/core/Vec.ts';
import { Archer } from '../src/entities/Archer.ts';
import { Arrow } from '../src/entities/Arrow.ts';
import { Boar } from '../src/entities/Boar.ts';
import { Heart } from '../src/entities/Heart.ts';
import { Nest } from '../src/entities/Nest.ts';
import { Player } from '../src/entities/Player.ts';
import { Slime } from '../src/entities/Slime.ts';
import { count, FakeControls, run, STEP, worldWith } from './helpers.ts';

const at = (x: number, y: number) => new Vec(x, y);
const heroHit = (damage: number, push = Vec.ZERO) => ({ from: 'hero' as const, damage, push });
const monsterHit = (damage: number) => ({ from: 'monster' as const, damage, push: Vec.ZERO });

describe('Player', () => {
  it('操作した向きに自分で歩く', () => {
    const controls = new FakeControls();
    const player = new Player(at(500, 500), controls);
    const world = worldWith(player);
    controls.direction = at(1, 0);
    run(world, 1);
    expect(player.position.x).toBeCloseTo(690);
    expect(player.position.y).toBe(500);
  });

  it('地面の外には出ない', () => {
    const controls = new FakeControls();
    const player = new Player(at(500, 500), controls);
    const world = worldWith(player);
    controls.direction = at(-1, 0);
    run(world, 5);
    expect(player.position.x).toBe(player.radius);
  });

  it('一振りで同じ相手に当たるのは 1 回だけ', () => {
    const controls = new FakeControls();
    const nest = new Nest(at(500, 560), (p) => new Slime(p), '#fff');
    const world = worldWith(new Player(at(500, 500), controls), nest);
    controls.attacking = true;
    run(world, STEP);
    controls.attacking = false;
    run(world, 0.3);
    expect(nest.hp).toBe(nest.maxHp - 1);
  });

  it('攻撃を受けた直後は、続けて攻撃を受けない', () => {
    const player = new Player(at(500, 500), new FakeControls());
    const world = worldWith(player);
    expect(player.takeHit(monsterHit(1), world)).toBe(true);
    expect(player.takeHit(monsterHit(1), world)).toBe(false);
    expect(player.hp).toBe(player.maxHp - 1);
  });
});

describe('Slime', () => {
  it('見える範囲に相手がいれば、近づいて体当たりする', () => {
    const player = new Player(at(500, 500), new FakeControls());
    const world = worldWith(player, new Slime(at(620, 500)));
    run(world, 4);
    expect(player.hp).toBeLessThan(player.maxHp);
  });

  it('大きいスライムは倒すと 2 匹に分かれ、小さいのは分かれない', () => {
    const big = new Slime(at(500, 500));
    const world = worldWith(big);
    big.takeHit(heroHit(99), world);
    world.tick(0);
    const children = world.entities.filter((e) => e instanceof Slime);
    expect(children).toHaveLength(2);

    run(world, 0.5);
    for (const child of children) child.takeHit(heroHit(99), world);
    world.tick(0);
    expect(count(world, Slime)).toBe(0);
  });
});

describe('Boar', () => {
  it('突進は途中で曲がらないので、横によければ当たらない', () => {
    const player = new Player(at(500, 500), new FakeControls());
    const controls = new FakeControls();
    const dodger = new Player(at(500, 500), controls);

    run(worldWith(player, new Boar(at(700, 500))), 2.5);
    expect(player.hp).toBeLessThan(player.maxHp);

    const world = worldWith(dodger, new Boar(at(700, 500)));
    run(world, 1.2);
    controls.direction = at(0, 1);
    run(world, 1);
    expect(dodger.hp).toBe(dodger.maxHp);
  });
});

describe('Archer', () => {
  it('近づかれると離れる', () => {
    const player = new Player(at(500, 500), new FakeControls());
    const archer = new Archer(at(560, 500));
    run(worldWith(player, archer), 1);
    expect(archer.position.distanceTo(player.position)).toBeGreaterThan(120);
  });

  it('矢を射って相手に当てる', () => {
    const player = new Player(at(500, 500), new FakeControls());
    run(worldWith(player, new Archer(at(700, 500))), 3.5);
    expect(player.hp).toBeLessThan(player.maxHp);
  });
});

describe('Arrow', () => {
  it('打ち返すと、射った側に当たる矢になる', () => {
    const archer = new Archer(at(700, 500));
    const arrow = new Arrow(at(600, 500), at(-1, 0), 'monster');
    const world = worldWith(archer, arrow);
    arrow.takeHit(heroHit(1, at(420, 0)));
    run(world, 0.5);
    expect(archer.hp).toBe(archer.maxHp - 1);
    expect(arrow.alive).toBe(false);
  });

  it('味方には当たらず通り抜ける', () => {
    const archer = new Archer(at(500, 500));
    const arrow = new Arrow(at(600, 500), at(-1, 0), 'monster');
    run(worldWith(archer, arrow), 1);
    expect(archer.hp).toBe(archer.maxHp);
    expect(arrow.alive).toBe(true);
  });
});

describe('Nest', () => {
  it('子が減ると産み足す', () => {
    const nest = new Nest(at(500, 500), (p) => new Boar(p), '#fff');
    const world = worldWith(nest);
    run(world, 10);
    expect(count(world, Boar)).toBe(2);

    world.entities.find((e) => e instanceof Boar)?.takeHit(heroHit(99), world);
    run(world, 10);
    expect(count(world, Boar)).toBe(2);
  });

  it('攻撃されても動かない', () => {
    const nest = new Nest(at(500, 500), (p) => new Slime(p), '#fff');
    const world = worldWith(nest);
    nest.takeHit(heroHit(1, at(400, 0)), world);
    run(world, 1);
    expect(nest.position).toEqual(at(500, 500));
  });
});

describe('Heart', () => {
  it('けがをしている相手だけが受け取る', () => {
    const player = new Player(at(500, 500), new FakeControls());
    const heart = new Heart(at(500, 500));
    const world = worldWith(player, heart);
    run(world, 0.1);
    expect(heart.alive).toBe(true);

    player.takeHit(monsterHit(2), world);
    run(world, 0.1);
    expect(heart.alive).toBe(false);
    expect(player.hp).toBe(player.maxHp - 1);
  });

  it('敵も拾える', () => {
    const boar = new Boar(at(500, 500));
    const world = worldWith(boar);
    boar.takeHit(heroHit(1), world);
    world.spawn(new Heart(boar.position));
    run(world, 0.1);
    expect(boar.hp).toBe(boar.maxHp);
  });
});
