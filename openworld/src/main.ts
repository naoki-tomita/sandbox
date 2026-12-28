import './style.css';
import { Game } from './Game.ts';
import { initPhysics } from './physics/Physics.ts';
import { generateTextureData } from './world/textureSet.ts';
import { World } from './world/World.ts';
import { parseSeed, randomSeedText } from './worldgen/seed.ts';

const status = document.getElementById('loadingStatus')!;
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

/** シードは URL に持たせる（再読み込みや URL の共有で同じ世界になる）。なければランダムに決める */
function resolveSeed(params: URLSearchParams): string {
  const given = params.get('seed')?.trim();
  if (given) return given;
  const seed = randomSeedText();
  params.set('seed', seed);
  history.replaceState(null, '', `?${params}`);
  return seed;
}

/** 別のシードの世界へ移る（開始位置などの指定は引き継がない） */
function setupSeedForm(): void {
  const form = document.getElementById('seedForm') as HTMLFormElement;
  const input = document.getElementById('seedInput') as HTMLInputElement;
  // 入力欄のクリックでゲームが始まらないようにする
  form.addEventListener('click', (e) => e.stopPropagation());
  form.addEventListener('keydown', (e) => e.stopPropagation());
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    location.search = `?seed=${encodeURIComponent(input.value.trim() || randomSeedText())}`;
  });
  document.getElementById('seedRandom')!.addEventListener('click', () => {
    location.search = `?seed=${randomSeedText()}`;
  });
}

async function boot(): Promise<void> {
  setupSeedForm();
  const params = new URLSearchParams(location.search);
  const seedText = resolveSeed(params);
  // テクスチャは Worker で並行して作る
  const textures = generateTextureData();
  status.textContent = '物理エンジンを準備中…';
  await initPhysics();
  status.textContent = 'ワールドを生成中…';
  await nextFrame();
  const world = new World(parseSeed(seedText));
  status.textContent = 'テクスチャを生成中…';
  const game = new Game(
    document.getElementById('game') as HTMLCanvasElement,
    world,
    seedText,
    await textures,
    params,
  );
  game.start();
  // デバッグ・自動テスト用
  (window as unknown as { game: Game }).game = game;
}

boot().catch((e) => {
  status.textContent = `起動に失敗しました: ${e}`;
  status.classList.add('error');
  console.error(e);
});
