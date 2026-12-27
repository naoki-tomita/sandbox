//! インタプリタ。AST をたどって計算する。

use std::collections::HashMap;
use std::fmt;

use crate::ast::{BinaryOp, Expr, Stmt, UnaryOp};

/// JS の値。
#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    Undefined,
    Number(f64),
}

impl fmt::Display for Value {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Value::Undefined => write!(f, "undefined"),
            Value::Number(n) => write!(f, "{n}"),
        }
    }
}

/// 実行中のエラー。
#[derive(Debug, Clone, PartialEq)]
pub enum RuntimeError {
    /// 宣言されていない変数を使った
    NotDefined(String),
}

#[derive(Debug, Default)]
pub struct Interpreter {
    /// 宣言済みの変数と、その値
    variables: HashMap<String, Value>,
}

impl Interpreter {
    pub fn new() -> Self {
        Self::default()
    }

    /// 文を順に実行し、最後に計算した式の値を返す。式がなければ `Undefined`。
    pub fn run(&mut self, program: &[Stmt]) -> Result<Value, RuntimeError> {
        let mut result = Value::Undefined;
        for stmt in program {
            match stmt {
                Stmt::Let { name, init } => {
                    let value = match init {
                        Some(expr) => self.eval(expr)?,
                        None => Value::Undefined,
                    };
                    self.variables.insert(name.clone(), value);
                }
                Stmt::Expr(expr) => result = self.eval(expr)?,
            }
        }
        Ok(result)
    }

    /// 式を計算して、値を返す。
    fn eval(&self, expr: &Expr) -> Result<Value, RuntimeError> {
        match expr {
            Expr::Number(n) => Ok(Value::Number(*n)),
            Expr::Identifier(name) => match self.variables.get(name) {
                Some(value) => Ok(value.clone()),
                None => Err(RuntimeError::NotDefined(name.clone())),
            },
            Expr::Unary { op, operand } => {
                let operand = self.eval(operand)?;
                Ok(eval_unary(*op, operand))
            }
            Expr::Binary { op, left, right } => {
                // JS と同じく、左を先に計算する
                let left = self.eval(left)?;
                let right = self.eval(right)?;
                Ok(eval_binary(*op, left, right))
            }
            Expr::Assign { .. } => todo!("変数への代入"),
        }
    }
}

fn eval_unary(op: UnaryOp, operand: Value) -> Value {
    let n = to_number(operand);
    Value::Number(match op {
        UnaryOp::Plus => n,
        UnaryOp::Minus => -n,
    })
}

fn eval_binary(op: BinaryOp, left: Value, right: Value) -> Value {
    let (l, r) = (to_number(left), to_number(right));
    Value::Number(match op {
        BinaryOp::Add => l + r,
        BinaryOp::Sub => l - r,
        BinaryOp::Mul => l * r,
        BinaryOp::Div => l / r,
    })
}

/// 計算に使えるように、値を数値に変換する。
fn to_number(value: Value) -> f64 {
    match value {
        Value::Undefined => f64::NAN,
        Value::Number(n) => n,
    }
}
