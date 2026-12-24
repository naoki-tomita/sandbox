//! インタプリタ。AST をたどって計算する。

use std::fmt;

use crate::ast::{BinaryOp, Expr, UnaryOp};

/// JS の値。
#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    Number(f64),
}

impl fmt::Display for Value {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Value::Number(n) => write!(f, "{n}"),
        }
    }
}

/// 実行中のエラー。四則演算は失敗しないので、まだ種類がない。
#[derive(Debug, Clone, PartialEq)]
pub enum RuntimeError {}

/// 式を計算して、値を返す。
pub fn eval(expr: &Expr) -> Result<Value, RuntimeError> {
    match expr {
        Expr::Number(n) => Ok(Value::Number(*n)),
        Expr::Unary { op, operand } => {
            let operand = eval(operand)?;
            Ok(eval_unary(*op, operand))
        }
        Expr::Binary { op, left, right } => {
            // JS と同じく、左を先に計算する
            let left = eval(left)?;
            let right = eval(right)?;
            Ok(eval_binary(*op, left, right))
        }
    }
}

fn eval_unary(op: UnaryOp, operand: Value) -> Value {
    let Value::Number(n) = operand;
    Value::Number(match op {
        UnaryOp::Plus => n,
        UnaryOp::Minus => -n,
    })
}

fn eval_binary(op: BinaryOp, left: Value, right: Value) -> Value {
    let (Value::Number(l), Value::Number(r)) = (left, right);
    Value::Number(match op {
        BinaryOp::Add => l + r,
        BinaryOp::Sub => l - r,
        BinaryOp::Mul => l * r,
        BinaryOp::Div => l / r,
    })
}
