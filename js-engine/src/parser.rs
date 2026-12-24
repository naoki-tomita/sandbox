//! 構文解析器。トークンを読んで AST を作る。

use crate::ast::Expr;
use crate::lexer::{LexError, Token};

#[derive(Debug, Clone, PartialEq)]
pub enum ParseError {
    /// トークンに区切る段階でのエラー
    Lex(LexError),
    /// 文法上、そこに来られないトークン。途中で終わったときは `Eof` になる
    UnexpectedToken(Token),
}

/// ソース全体を 1 つの式として読む。
pub fn parse(_source: &str) -> Result<Expr, ParseError> {
    todo!("構文解析器の実装")
}
