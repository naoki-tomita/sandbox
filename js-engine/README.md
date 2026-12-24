# js-engine

JavaScript を実行するインタプリタ。仕組みを学ぶために、外部クレートを使わず小さく作っていく。

```
ソースコード → Lexer（トークン） → Parser（AST） → Interpreter（実行）
```

- `src/lexer.rs` — 文字列をトークンに区切る
- `src/ast.rs` — AST の型。S 式で表示できる
- `src/parser.rs` — トークンから AST を作る
- `src/interpreter.rs` — AST をたどって計算する
- `src/main.rs` — 引数のコードを読み、いまは AST を S 式で表示する
- `tests/lexer.rs` — 字句解析器の仕様を表すテスト
- `tests/parser.rs` — 構文解析器の仕様を表すテスト
- `tests/interpreter.rs` — インタプリタの仕様を表すテスト

```sh
cargo test
cargo run -- '1 + 2 * 3'
```
