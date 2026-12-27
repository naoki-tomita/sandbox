//! 抽象構文木（AST）。括弧は木の形で表されるので、ノードとしては残らない。

use std::fmt;

/// 文。プログラムは文の並びになる。
#[derive(Debug, Clone, PartialEq)]
pub enum Stmt {
    /// `let x = 1`。`let x` のように初期値がなければ `init` は `None`
    Let { name: String, init: Option<Expr> },
    /// 式だけの文
    Expr(Expr),
}

#[derive(Debug, Clone, PartialEq)]
pub enum Expr {
    Number(f64),
    /// 変数の参照
    Identifier(String),
    /// 値を 1 つ取る演算子。`-1` など
    Unary {
        op: UnaryOp,
        operand: Box<Expr>,
    },
    /// 値を左右に 2 つ取る演算子。`1 + 2` など
    Binary {
        op: BinaryOp,
        left: Box<Expr>,
        right: Box<Expr>,
    },
    /// 変数への代入。`x = 1` など。式なので、代入した値がそのまま式の値になる
    Assign {
        name: String,
        value: Box<Expr>,
    },
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum UnaryOp {
    Plus,
    Minus,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum BinaryOp {
    Add,
    Sub,
    Mul,
    Div,
}

/// S 式で表示する。`let x = 1` は `(let x 1)` になる。
impl fmt::Display for Stmt {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Stmt::Let { name, init: None } => write!(f, "(let {name})"),
            Stmt::Let {
                name,
                init: Some(init),
            } => write!(f, "(let {name} {init})"),
            Stmt::Expr(expr) => write!(f, "{expr}"),
        }
    }
}

/// S 式で表示する。`1 + 2 * 3` は `(+ 1 (* 2 3))` になる。
impl fmt::Display for Expr {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Expr::Number(n) => write!(f, "{n}"),
            Expr::Identifier(name) => write!(f, "{name}"),
            Expr::Unary { op, operand } => write!(f, "({op} {operand})"),
            Expr::Binary { op, left, right } => write!(f, "({op} {left} {right})"),
            Expr::Assign { name, value } => write!(f, "(= {name} {value})"),
        }
    }
}

impl fmt::Display for UnaryOp {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str(match self {
            UnaryOp::Plus => "+",
            UnaryOp::Minus => "-",
        })
    }
}

impl fmt::Display for BinaryOp {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str(match self {
            BinaryOp::Add => "+",
            BinaryOp::Sub => "-",
            BinaryOp::Mul => "*",
            BinaryOp::Div => "/",
        })
    }
}
