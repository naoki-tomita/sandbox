# js-engine

JavaScript を実行するインタプリタ。仕組みを学ぶために、外部クレートを使わず小さく作っていく。

```
ソースコード → Lexer（トークン） → Parser（AST） → Interpreter（実行）
```

- `src/lexer.rs` — 文字列をトークンに区切る
- `src/main.rs` — 引数のコードを読み、いまはトークンを表示する
- `tests/lexer.rs` — 字句解析器の仕様を表すテスト

```sh
cargo test
cargo run -- '1 + 2 * 3'
```
