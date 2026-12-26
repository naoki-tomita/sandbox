//! 構文解析器。トークンを読んで AST を作る。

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
    // TODO: いまは 1 つの式しか読めない
    let mut parser = Parser::new(source)?;
    let expr = parser.parse_expr(0)?;
    parser.expect(TokenKind::Eof)?;
    Ok(vec![Stmt::Expr(expr)])
}

struct Parser {
    lexer: Lexer,
    /// まだ使っていない、次のトークン
    current: Token,
}

impl Parser {
    fn new(source: &str) -> Result<Self, ParseError> {
        let mut lexer = Lexer::new(source);
        let current = lexer.next_token()?;
        Ok(Self { lexer, current })
    }

    /// 強さが `min` 以上の二項演算子だけを取り込んで、式を読む。
    fn parse_expr(&mut self, min: u8) -> Result<Expr, ParseError> {
        let mut left = self.parse_unary()?;
        while let Some((op, precedence)) = binary_op(&self.current.kind)
            && precedence >= min
        {
            self.advance()?;
            // 右側は自分より強い演算子だけを取り込む。同じ強さなら左からまとまる
            let right = self.parse_expr(precedence + 1)?;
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

    /// 演算子を含まない、いちばん小さな式を読む。数値か、括弧で囲まれた式。
    fn parse_primary(&mut self) -> Result<Expr, ParseError> {
        match self.current.kind {
            TokenKind::Number(n) => {
                self.advance()?;
                Ok(Expr::Number(n))
            }
            TokenKind::LParen => {
                self.advance()?;
                let expr = self.parse_expr(0)?;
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
