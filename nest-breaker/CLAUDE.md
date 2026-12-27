# CLAUDE.md — nest-breaker

見下ろし型の 2D アクション（Canvas 2D + TypeScript、実行時の依存なし）。
**オブジェクト指向でゲームシステムを作ること** 自体が目的の題材なので、手軽さより次の設計方針を優先する。

```bash
npm run dev    # 開発サーバ
npm test       # vitest（画面なしで世界だけを動かす）
npm run build  # tsc + vite build
```

## クラスの関係

```
Entity                 tick / render / takeHit / heal
├─ Character           HP・よろけ・吹き飛び・押し合い。子は think だけ書く
│  ├─ Player           Controls を見て決める
│  └─ Monster          体当たり・ハートを落とす
│     ├─ Slime         跳ねる。倒すと分裂
│     ├─ Boar          溜めてから突進
│     ├─ Archer        距離を保って矢を射る
│     └─ Nest          動かない。子を産む
├─ Slash / Arrow       攻撃も自分で動き、自分で当てる
├─ Heart               触れた相手に回復を持ちかける
└─ Puff                煙
```

`World` は全員に `tick` を配るだけ。`Stage` は初期配置と勝敗、`Game` は時計・カメラ・画面を受け持つ。

## 設計方針

- **自分のことは自分で決める**: 動きは各クラスの `think` / `tick` に書く。`World` や `Game` から動かさない。
- **相手の種類を調べない**: `src/` では `instanceof` や種類の文字列で分岐しない。`takeHit` / `heal` を呼び、反応は受け手に任せる。矢の打ち返しも `Arrow.takeHit` の中だけでできている。
- **他人の状態を書き換えない**: 位置や HP を変えられるのは本人だけ。押し合いも、互いに自分がよける。
- **生成と消滅は tick の境目で反映**: `world.spawn()` した相手が動き出すのは次の tick から。
- **乱数は `world.random`** を使う（テストで固定するため）。背景など見た目だけのものは除く。

敵を増やすときは `Monster` を継承して `think` と `drawBody` を書き、`Stage` で置く。`World` の変更は要らないはず。
