//! インタプリタ。AST をたどって計算する。

use crate::ast::Expr;

/// JS の値。
#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    Number(f64),
}

/// 実行中のエラー。四則演算は失敗しないので、まだ種類がない。
#[derive(Debug, Clone, PartialEq)]
pub enum RuntimeError {}

/// 式を計算して、値を返す。
pub fn eval(_expr: &Expr) -> Result<Value, RuntimeError> {
    todo!("インタプリタの実装")
}
