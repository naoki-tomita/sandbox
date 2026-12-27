use js_engine::interpreter::{self, Value};
use js_engine::parser::parse;

/// ソースを読んで計算し、結果の値を返す。
fn run(source: &str) -> Value {
    let result = interpreter::run(&parse(source).unwrap()).unwrap();
    result.expect("式が 1 つはあるはず")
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
