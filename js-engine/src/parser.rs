//! 構文解析器。トークンを読んで AST を作る。

use std::collections::HashSet;

use crate::ast::{BinaryOp, Expr, Stmt, UnaryOp};
use crate::lexer::{LexError, Lexer, Token, TokenKind};

#[derive(Debug, Clone, PartialEq)]
pub enum ParseError {
    /// トークンに区切る段階でのエラー
    Lex(LexError),
    /// 文法上、そこに来られないトークン。途中で終わったときは `Eof` になる
    UnexpectedToken(Token),
    /// 同じ名前の変数を 2 回宣言した。トークンは 2 回目の変数名
    AlreadyDeclared(Token),
}

impl From<LexError> for ParseError {
    fn from(error: LexError) -> Self {
        ParseError::Lex(error)
    }
}

/// ソース全体を文の並びとして読む。
pub fn parse(source: &str) -> Result<Vec<Stmt>, ParseError> {
    Parser::new(source)?.parse_program()
}

/// `parse_xxx` は、どれも次の約束に従う。
///
/// - 呼ぶとき: `current` は、読みたいものの最初のトークン。呼ぶ側が先に進めておかない
/// - 成功したとき: `current` は、読んだものの次のトークン。それが正しいかは呼ぶ側が確かめる
/// - 失敗したとき: 途中まで進んでいる。続きは読めないので、呼ぶ側は `?` でそのまま返す
struct Parser {
    lexer: Lexer,
    /// まだ使っていない、次のトークン
    current: Token,
    /// ここまでに宣言された変数名
    declared: HashSet<String>,
}

impl Parser {
    fn new(source: &str) -> Result<Self, ParseError> {
        let mut lexer = Lexer::new(source);
        let current = lexer.next_token()?;
        Ok(Self {
            lexer,
            current,
            declared: HashSet::new(),
        })
    }

    fn parse_program(&mut self) -> Result<Vec<Stmt>, ParseError> {
        let mut program = Vec::new();
        loop {
            match self.current.kind {
                TokenKind::Eof => return Ok(program),
                // 前の文の終わりか、余分な `;`
                TokenKind::Semicolon => self.advance()?,
                _ => {
                    program.push(self.parse_stmt()?);
                    self.check_end_of_stmt()?;
                }
            }
        }
    }

    fn parse_stmt(&mut self) -> Result<Stmt, ParseError> {
        match self.current.kind {
            TokenKind::Let => self.parse_let(),
            _ => Ok(Stmt::Expr(self.parse_expr()?)),
        }
    }

    fn parse_let(&mut self) -> Result<Stmt, ParseError> {
        self.expect(TokenKind::Let)?;
        let TokenKind::Identifier(name) = self.current.kind.clone() else {
            return Err(self.unexpected());
        };
        if !self.declared.insert(name.clone()) {
            return Err(ParseError::AlreadyDeclared(self.current.clone()));
        }
        self.advance()?;

        let init = if self.current.kind == TokenKind::Equal {
            self.advance()?;
            Some(self.parse_expr()?)
        } else {
            None
        };
        Ok(Stmt::Let { name, init })
    }

    /// 文がここで終われるかを確かめる。`;` がなくても、改行かソースの終わりなら終われる。
    fn check_end_of_stmt(&self) -> Result<(), ParseError> {
        let ends = matches!(self.current.kind, TokenKind::Semicolon | TokenKind::Eof)
            || self.current.newline_before;
        if ends { Ok(()) } else { Err(self.unexpected()) }
    }

    /// 式を 1 つ読む。
    fn parse_expr(&mut self) -> Result<Expr, ParseError> {
        self.parse_binary(0)
    }

    /// 強さが `min` 以上の二項演算子だけを取り込んで、式を読む。
    /// `min` は優先順位を扱うためのものなので、ほかからは `parse_expr` を呼ぶ。
    fn parse_binary(&mut self, min: u8) -> Result<Expr, ParseError> {
        let mut left = self.parse_unary()?;
        while let Some((op, precedence)) = binary_op(&self.current.kind)
            && precedence >= min
        {
            self.advance()?;
            // 右側は自分より強い演算子だけを取り込む。同じ強さなら左からまとまる
            let right = self.parse_binary(precedence + 1)?;
            left = Expr::Binary {
                op,
                left: Box::new(left),
                right: Box::new(right),
            };
        }
        Ok(left)
    }

    fn parse_unary(&mut self) -> Result<Expr, ParseError> {
        let op = match self.current.kind {
            TokenKind::Plus => UnaryOp::Plus,
            TokenKind::Minus => UnaryOp::Minus,
            _ => return self.parse_primary(),
        };
        self.advance()?;
        let operand = self.parse_unary()?;
        Ok(Expr::Unary {
            op,
            operand: Box::new(operand),
        })
    }

    /// 演算子を含まない、いちばん小さな式を読む。数値か、変数か、括弧で囲まれた式。
    fn parse_primary(&mut self) -> Result<Expr, ParseError> {
        match self.current.kind.clone() {
            TokenKind::Number(n) => {
                self.advance()?;
                Ok(Expr::Number(n))
            }
            TokenKind::Identifier(name) => {
                self.advance()?;
                Ok(Expr::Identifier(name))
            }
            TokenKind::LParen => {
                self.advance()?;
                let expr = self.parse_expr()?;
                self.expect(TokenKind::RParen)?;
                Ok(expr)
            }
            _ => Err(self.unexpected()),
        }
    }

    /// 次のトークンが `kind` なら進み、違えばエラーにする。
    fn expect(&mut self, kind: TokenKind) -> Result<(), ParseError> {
        if self.current.kind != kind {
            return Err(self.unexpected());
        }
        self.advance()
    }

    /// 次のトークンへ進む。`current` を書き換えるのはここだけ。
    fn advance(&mut self) -> Result<(), ParseError> {
        self.current = self.lexer.next_token()?;
        Ok(())
    }

    fn unexpected(&self) -> ParseError {
        ParseError::UnexpectedToken(self.current.clone())
    }
}

/// 二項演算子とその強さを返す。強いほど先にまとまる。
fn binary_op(kind: &TokenKind) -> Option<(BinaryOp, u8)> {
    match kind {
        TokenKind::Plus => Some((BinaryOp::Add, 1)),
        TokenKind::Minus => Some((BinaryOp::Sub, 1)),
        TokenKind::Star => Some((BinaryOp::Mul, 2)),
        TokenKind::Slash => Some((BinaryOp::Div, 2)),
        _ => None,
    }
}
