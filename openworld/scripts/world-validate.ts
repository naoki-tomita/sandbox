/**
 * npm run world:validate — いくつかのシードでワールドを生成し、破綻（道の水没、家の浮き、開始位置が水中…）がないか調べる。
 *
 *   npm run world:validate                         既定のシード
 *   npm run world:validate -- --seed 12345         シードを指定
 *   npm run world:validate -- --seed 12345 --probe x,z  地点の高さ・気候・バイオームを表示
 *   npm run world:validate -- --strict             警告があれば失敗にする（CI 用）
 */
import { checkWorld } from '../src/worldgen/checks.ts';
import { parseSeed } from '../src/worldgen/seed.ts';
import { WorldGenerator } from '../src/worldgen/WorldGenerator.ts';

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

const seeds = arg('seed') !== undefined ? [arg('seed')!] : ['1', '2', '3', 'astel', 'minecraft', '20260101'];
let total = 0;
for (const seed of seeds) {
  const gen = new WorldGenerator(parseSeed(seed));
  const probe = arg('probe');
  if (probe) {
    const [x, z] = probe.split(',').map(Number);
    const p = gen.point(x, z);
    console.log(`(${x}, ${z})  高さ ${p.height.toFixed(1)}m  ${gen.biomeAt(x, z)}  気温 ${p.temperature.toFixed(2)}  湿度 ${p.humidity.toFixed(2)}  道まで ${p.road.toFixed(0)}m`);
    continue;
  }
  const t = performance.now();
  const r = checkWorld(gen, 3);
  const s = gen.spawn();
  console.log(`seed ${seed}: 村 ${r.villages}  道 ${r.roads}  橋 ${r.bridges}  開始 (${s.x.toFixed(0)}, ${s.z.toFixed(0)})  警告 ${r.warnings.length}  ${(performance.now() - t).toFixed(0)}ms`);
  r.warnings.slice(0, 20).forEach((w) => console.log(`  - ${w}`));
  total += r.warnings.length;
}
if (total && process.argv.includes('--strict')) process.exit(1);
