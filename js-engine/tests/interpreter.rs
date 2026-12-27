use js_engine::interpreter::{Interpreter, RuntimeError, Value};
use js_engine::parser::parse;

fn try_run(source: &str) -> Result<Value, RuntimeError> {
    Interpreter::new().run(&parse(source).unwrap())
}

/// ソースを実行し、最後に計算した式の値を返す。
fn run(source: &str) -> Value {
    try_run(source).unwrap()
}

#[test]
fn 数値はそのまま値になる() {
    assert_eq!(run("1.5"), Value::Number(1.5));
}

#[test]
fn 四則演算を計算できる() {
    assert_eq!(run("7 + 2"), Value::Number(9.0));
    assert_eq!(run("7 - 2"), Value::Number(5.0));
    assert_eq!(run("7 * 2"), Value::Number(14.0));
    assert_eq!(run("7 / 2"), Value::Number(3.5));
}

#[test]
fn 優先順位と括弧に従って計算する() {
    assert_eq!(run("1 + 2 * 3"), Value::Number(7.0));
    assert_eq!(run("(1 + 2) * 3"), Value::Number(9.0));
    assert_eq!(run("10 - 3 - 2"), Value::Number(5.0));
    assert_eq!(run("2 * (1 + 2 * 3)"), Value::Number(14.0));
}

#[test]
fn 単項演算子を計算できる() {
    assert_eq!(run("-2"), Value::Number(-2.0));
    assert_eq!(run("+2"), Value::Number(2.0));
    assert_eq!(run("1 - -2"), Value::Number(3.0));
    assert_eq!(run("-(1 + 2)"), Value::Number(-3.0));
}

#[test]
fn 小数の誤差もjsと同じになる() {
    assert_eq!(run("0.1 + 0.2"), Value::Number(0.30000000000000004));
}

#[test]
fn ゼロで割ってもエラーにならない() {
    assert_eq!(run("1 / 0"), Value::Number(f64::INFINITY));
    assert_eq!(run("-1 / 0"), Value::Number(f64::NEG_INFINITY));
    // NaN は自分自身とも等しくないので、assert_eq! では比べられない
    assert!(matches!(run("0 / 0"), Value::Number(n) if n.is_nan()));
}

#[test]
fn マイナスゼロを区別する() {
    // 0 と -0 は等しいと判定されるので、割り算の結果で見分ける
    assert_eq!(run("1 / -0"), Value::Number(f64::NEG_INFINITY));
}

// --- 変数 ---

#[test]
fn 宣言した変数を使える() {
    assert_eq!(run("let x = 1; x + 2"), Value::Number(3.0));
    assert_eq!(run("let x = 1\nlet y = x + 2\nx * y"), Value::Number(3.0));
}

#[test]
fn 初期値のない変数はundefinedになる() {
    assert_eq!(run("let x; x"), Value::Undefined);
}

#[test]
fn undefinedを計算するとnanになる() {
    assert!(matches!(run("let x; x + 1"), Value::Number(n) if n.is_nan()));
    assert!(matches!(run("let x; -x"), Value::Number(n) if n.is_nan()));
}

#[test]
fn 最後に計算した式の値が結果になる() {
    assert_eq!(run("1; 2"), Value::Number(2.0));
    // let は値を持たないので、その前の式の値が残る。JS の eval と同じ
    assert_eq!(run("1; let x = 2"), Value::Number(1.0));
    assert_eq!(run("let x = 1"), Value::Undefined);
    assert_eq!(run(""), Value::Undefined);
}

#[test]
fn 宣言していない変数を使うとエラーになる() {
    let not_defined = Err(RuntimeError::NotDefined("x".into()));
    assert_eq!(try_run("x"), not_defined);
    assert_eq!(try_run("x; let x = 1"), not_defined);
    assert_eq!(try_run("let x = x"), not_defined);
}
