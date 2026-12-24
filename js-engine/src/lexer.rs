//! 字句解析器。ソースコードをトークンに区切る。

#[derive(Debug, Clone, PartialEq)]
pub enum TokenKind {
    Number(f64),
    Plus,
    Minus,
    Star,
    Slash,
    LParen,
    RParen,
    /// ソースの終わり
    Eof,
}

/// 位置はバイト数ではなく、先頭から数えた文字数（`char` の数）。
#[derive(Debug, Clone, PartialEq)]
pub struct Token {
    pub kind: TokenKind,
    pub start: usize,
    /// 終わりの位置。この位置の文字は含まない
    pub end: usize,
    /// 直前のトークンとの間に改行があったか。セミコロンの自動挿入で使う
    pub newline_before: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub enum LexError {
    UnexpectedChar { ch: char, pos: usize },
}

pub struct Lexer {}

impl Lexer {
    pub fn new(_source: &str) -> Self {
        Self {}
    }

    /// 次のトークンを 1 つ返す。終わりまで読んだ後は、何度呼んでも `Eof` を返す。
    pub fn next_token(&mut self) -> Result<Token, LexError> {
        todo!("字句解析器の実装")
    }
}
