# CLAUDE.md — openworld

3D オープンワールド（探索・アクションRPG を目指す）のプロトタイプ。ワールドは Minecraft と同じ方式で、
**シード値から、歩いた先をチャンク単位でその場で生成する無限の世界**（見た目はなめらかな地形で、ブロックではない）。

## ビルド・開発

```bash
npm run dev             # 開発サーバ
npm run build           # tsc + vite build
npm test                # vitest（ワールド生成・チャンクの読み込み・当たり判定・アニメーション）
npm run world:validate  # 複数のシードで生成し、破綻（道の水没・地形の断層・家の浮き…）を検出（-- --seed s / -- --seed s --probe x,z / -- --strict）
npm run world:preview   # 俯瞰画像を preview/world.png に出力（-- --seed s --at x,z --size m --width px --biome）
```

`main` へのマージで `.github/workflows/deploy.yml` が GitHub Pages の `/sandbox/openworld/` に配置する
（`vite.config.ts` の `base`）。openworld に差分がある PR では `.github/workflows/openworld.yml` がテストと `world:validate -- --strict` を実行する。

## アーキテクチャ

three.js（描画）+ Rapier（`@dimforge/rapier3d-compat`、物理）の上に薄い自作エンジン層を載せている。

```
main.ts → Game.ts → { core, physics, world, player, mount, debug } → worldgen → core/random
                                  world/generatorWorker.ts (Worker) ↗
```

| 場所 | 責務 |
|---|---|
| `src/config.ts` | 全定数（チャンク、移動、カメラ、時間、影…） |
| `src/core/Loop.ts` | 固定ステップ(60Hz)の物理 + 可変フレーム描画（補間 alpha） |
| `src/core/Input.ts` | キーボード/マウス → アクション（moveX/moveZ, jump, sprint, look）。タッチはここに足す |
| `src/physics/Physics.ts` | Rapier World の薄いラッパー。重力はキャラ側で扱う |
| `src/worldgen/` | **three/Rapier 非依存の純 TS**。メインスレッド・Worker・Node(CLI/テスト) 共用 |
| `  Terrain.ts` | 自然の地形。複数のノイズ（大陸度・侵食・尾根・気温・湿度・川）から任意の座標の高さと気候を求める |
| `  biome.ts` | バイオームの決め方、地表と植生の確率表、気候による草の色味 |
| `  settlements.ts` / `roads.ts` | 村・道・遺跡などの配置 / 村どうしを結ぶ経路探索と橋 |
| `  WorldGenerator.ts` | 上をまとめ、`chunk(cx, cz)`（地形）と `objects(cx, cz)`（配置物）を返す入口 |
| `  jobs.ts` / `checks.ts` | Worker に頼む仕事の型と実行 / 破綻の検出 |
| `  catalog.ts` / `surface.ts` | 配置物の種類と寸法・当たり判定 / 地表の種類と色 |
| `src/world/World.ts` | メインスレッドから見たワールド。読み込み済みチャンクを溜め、高さ・地表・配置物を答える |
| `src/world/Streamer.ts` / `GeneratorPool.ts` | 視点の周りのタイルを近い順に頼み、届いたものを少しずつ場面に加える / 仕事を Worker に割り振る |
| `src/world/ChunkManager.ts` | 詳細チャンクと遠景タイルのメッシュ、プレイヤー周辺の当たり判定 |
| `src/world/textures.ts` | テクスチャの手続き生成（地表 8 種 + 配置物の模様 6 種、色ムラ、水の法線）。起動時に Worker (`textureWorker.ts`) で生成 |
| `src/world/terrainMaterial.ts` | 地形シェーダー。頂点の地表の重み + テクスチャ配列を画素ごとに高さで混ぜる、道は縁までの距離を補間して切り抜く、草に気候の色味、急斜面は岩（三方向投影）、バンプ |
| `src/world/Grass.ts` | プレイヤー周辺の草（GPU インスタンシング。高さ・密度テクスチャから配置、風で揺れる、花） |
| `src/world/Props.ts` | 配置物を区画（256m）× 種類 × パーツで InstancedMesh にまとめて描画。区画ごとに追加・破棄する。模様はワールド座標の三方向投影 |
| `src/world/Water.ts` / `Sky.ts` | 水面（視点に付いて動く 1 枚の板。波の法線 + 空の映り込み） / 空・太陽・影・フォグ・昼夜・環境マップ |
| `src/player/` | Rapier のキネマティック・キャラクターコントローラ、アバター、三人称カメラ |
| `src/player/character/` | キャラクターのモデル（関節の階層）と手続きアニメーション（下記） |
| `src/mount/` | 乗れる馬（下記）。`Horses` が配置物の `horse` を出し入れ・更新し、`Game` が乗り降りと入力の受け渡しをする |
| `src/debug/` | F3 の HUD、T のフリーカメラ |
| `scripts/` | Node 用 CLI（validate / preview） |

設計方針:
- **Game がコンポジションルート**。ECS・イベントバス・DI はまだ入れない（必要になってから）。
- **worldgen は純関数**。描画・物理から切り離し、決定的（同じ入力 → 同じ結果）に保つ。
- 当たり判定はプレイヤー周辺（`physicsRadius`）だけ。フリーカメラ移動中は作らない。
- 頂点・インスタンスの座標はタイルの角からの相対で持つ（原点から遠くても描画の精度が落ちない）。物理は float32 なので、実用上は原点から 100km 程度まで。
- 遠景メッシュは詳細チャンクが敷き詰まった半径の内側をシェーダーで discard して重なりを避けている。
- Rapier の heightfield は **z 方向の添字が最も速く変わる** 並び（`ChunkManager.buildColliders`）。`test/streaming.test.ts` で担保。

### URL パラメータ（動作確認用）

`?seed=..` シード（数字でも文字列でもよい。省略するとランダムに決めて URL に書き込む）、`&x=..&z=..` 開始位置、`&facing=度`、`&t=時`、`&debug=1`（HUD）、
`&free=1&h=高さ&pitch=見下ろす角度`（フリーカメラで開始）、`&autoplay=1`（ポインターロックなしで開始。自動テスト用）、
`&quality=low`（草 1/4・影の解像度半分。Playwright のソフトウェア描画ではこれを付けないと 1 フレームに数十秒かかる）。
`window.game` から `Game` を参照できる。Playwright で確認する場合はソフトウェア描画なので fps は数フレーム程度になる。

### キャラクター（モデルとアニメーション）

外部アセットは使わず、プリミティブを関節の階層に組んだモデルを、コードで計算したポーズで動かす。

- `CharacterModel.ts`: 見た目と関節（hips / spine / chest / neck / head / upperArm / lowerArm / hand / thigh / shin / foot / capeU / capeL、左右は L/R）。
  全高約 1.8m、足元が原点、+Z が正面。`apply(pose)` で関節の回転を設定する。
- `poses.ts`: 状態ごとのポーズを返す純関数（idle / walk / run / jumpUp / fall / landing / swimStroke / treadWater）。
  ポーズは「`関節.軸` → ラジアン」の表（ほかに `hipsY`, `rootPitch`, `rootRoll`, `blink`）。符号の約束はファイル先頭のコメント参照。
- `CharacterAnimator.ts`: 速度・接地・落下速度・泳ぎから重みを滑らかに動かしてポーズを合成する。脚の周期は進んだ距離に合わせる（足が滑らない）。
  着地の沈み込み、旋回時の傾き、まばたきもここ。
- 調整は `npm run dev` → `/sandbox/openworld/character.html`（全状態を並べるビューア。`?t=秒` で停止、`?yaw=度` で向き、`?slot=番号` で 1 体を拡大）。
  ゲーム内は `?camDist=4` でカメラを寄せられる。

### 馬（乗り物）

- 操作: 馬の近くで `E` で乗る / 降りる。乗馬中は `W`（カメラの向き基準）で速歩、`Shift` で襲歩、`Space` で跳躍（柵を越えられる）。
  `Q` は指笛で、最後に乗った馬（いなければ近くの馬）が駆け寄ってくる（`whistleRange` 以内）。
- `Horses.ts`: 村の区画が読み込まれると厩舎の前に出て、大きく離れると消える（最後に乗った馬は残る）。
- `Horse.ts`: 馬 1 頭。プレイヤーとは別のキネマティック・キャラクターコントローラ（太めの縦カプセル）を持つ。
  向いている方向へしか進まず、入力の方向へは旋回速度の範囲で向きを変える。**深い水（`maxWadeDepth` 超）の手前で止まる** ので川は橋で渡る。
  登れる斜面は人より緩い（`maxSlopeDeg`）。当たり判定はプレイヤー周辺にしか無いので、遠くの馬は高さグリッドに沿わせて動かす。
- 乗馬中はプレイヤーの当たり判定を切り、位置を馬に合わせる（`PlayerController.setMounted / follow`）。
  描画は 馬のポーズ → 鞍の位置に乗り手（`PlayerAvatar.updateRiding`）→ 手綱を手へ、の順。
- `HorseModel.ts` / `horsePoses.ts` / `HorseAnimator.ts`: 人型と同じ方式（関節の階層 + 純関数のポーズ）。
  歩法は常歩（4 拍）・速歩（対角）・襲歩で、速さに応じて重みを移す。乗り手の姿勢 `riderPose` もここ。
  モデルは関節ごと・材質ごとにジオメトリをまとめて描画呼び出しを減らしている。遠い馬（350m 超）は描かない。
- 調整は `npm run dev` → `/sandbox/openworld/horse.html`（歩法と乗馬を並べるビューア。`?t=` `?yaw=` `?slot=` は人型と同じ）。
- 数値は `config.ts` の `horse`（速さ・加速・旋回・跳躍・水深・乗り降りの距離）。

---

## ワールド生成のしくみ

### 守ること

- **同じシードなら、どの順番で・どのスレッドで生成しても同じ結果**。`Math.random()` や時刻、生成済みの隣のチャンクに依存しない。
  乱数は `hashSeed(seed, 用途, 座標…)` から作る。
- **1 点の計算は局所的に**。`Terrain.sample(x, z)` は座標だけで決まる。村や道のように広がりのあるものは大きな格子（セル）ごとに抽選し、
  影響範囲をセルの内側（道は 2 つのセルの内側）に収める。これで、ある地点を調べるのに必要なセルが限られ、チャンクの境目も一致する。
- 高さは **連続** にする。条件分岐で効果を打ち切るときは、その手前で影響を 0 まで落とす（怠ると断層ができる。`checks.ts` が検出する）。
- 生成のルールを変えると、同じシードでも世界が変わる（保存データを入れるときは版の管理が必要）。

### 座標系

x, z は無限（負もある）。y が上、単位はメートル。海面は世界のどこでも y = 0。
向き（ラジアン）は **0 = +Z、π/2 = +X**。建物の正面（扉）は +Z 側。プレビュー画像は右へ +x、下へ +z。

### 段階

1. **自然の地形**（`Terrain.sample`）: 大陸度 → 標高の基本形（`CONTINENT` の折れ線）、侵食 → 丘の大きさと山の有無、尾根ノイズ → 山、
   湖のノイズ → 窪地、川のノイズが 0 になる線 → 川（海面より低く削ると水が見える。谷の幅は両側の高さに合わせる）。
2. **村**（`Settlements.village`、1280m のセルごと）: 候補地のうち、周囲が乾いていて最も平らな所。`layout` が家・井戸・厩舎・畑・看板を並べる。
3. **道**（`findRoad`）: 右隣・下隣の村へ A* で経路を探し（急坂と水は高コスト）、曲線にならし、水の上は `bridge` を並べる。
   長い橋（5 個超）が要るなら道は作らない。
4. **造成**（`Settlements.shape`）: 道と村の敷地に合わせて地形をならす。
5. **バイオーム**（`pickBiome`）: 標高・内陸度・気温・湿度から決め、地表と植生が決まる。
6. **遺跡など**（`Settlements.landmark`、640m のセルごと）: 石柱の輪・野営地・見張り塔・海辺の灯台。
7. **植生**（`WorldGenerator.objects`）: 8m 四方ごとに 1 回抽選。

### 読み込みの層（`config.ts` の `chunk`）

| 層 | タイル | 間隔 | 範囲 | 作る場所 |
|---|---|---|---|---|
| 詳細な地形 | 64m | 2m | 半径 384m | Worker |
| 配置物 | 256m | - | 半径 1200m | Worker |
| 遠景 | 512m | 16m | 半径 2800m（霧の果て） | Worker |
| 当たり判定 | 64m | 2m | 周囲 3×3 | メインスレッド（同期。通常は読み込み済みの詳細チャンクを使う） |

### 変更の手順

1. `src/worldgen/` を編集する（バイオームを足すなら `biome.ts` の `BIOMES` / `BIOME_INFO` / `pickBiome` と、`world-preview.ts` の色。
   配置物を足すなら `catalog.ts` と `Props.ts` の `buildModels`）。
2. `npm run world:validate` で警告 0、`npm run world:preview -- --seed 1 --size 9000` の画像を Read で見て確認する。
3. `npm test`。ゲーム内は `npm run dev` → `?seed=1&free=1&x=..&z=..&h=60&pitch=20`。

## three.js / 依存のバージョン

three は最新（r18x）。`fps/` とは違い色管理・ライト強度は現行仕様（物理ベース）前提。
Rapier は compat 版（WASM を base64 同梱）なのでバンドルが 5MB 近くある。必要になったら非 compat 版 + WASM 分離を検討する。
