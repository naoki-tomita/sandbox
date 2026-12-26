//! 字句解析器。ソースコードをトークンに区切る。

#[derive(Debug, Clone, PartialEq)]
pub enum TokenKind {
    Number(f64),
    /// 変数名など
    Identifier(String),
    Let,
    Plus,
    Minus,
    Star,
    Slash,
    LParen,
    RParen,
    Equal,
    Semicolon,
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

pub struct Lexer {
    chars: Vec<char>,
    /// 次に読む文字の位置
    pos: usize,
}

impl Lexer {
    pub fn new(source: &str) -> Self {
        Self {
            chars: source.chars().collect(),
            pos: 0,
        }
    }

    /// 次のトークンを 1 つ返す。終わりまで読んだ後は、何度呼んでも `Eof` を返す。
    pub fn next_token(&mut self) -> Result<Token, LexError> {
        let newline_before = self.skip_whitespace();
        let start = self.pos;
        let kind = self.read_kind()?;
        Ok(Token {
            kind,
            start,
            end: self.pos,
            newline_before,
        })
    }

    fn read_kind(&mut self) -> Result<TokenKind, LexError> {
        let Some(ch) = self.peek(0) else {
            return Ok(TokenKind::Eof);
        };
        let kind = match ch {
            '0'..='9' => return Ok(self.read_number()),
            // `.5` のように、すぐ後ろが数字のときだけ数値になる
            '.' if self.is_digit(1) => return Ok(self.read_number()),
            _ if is_name_start(ch) => return Ok(self.read_name()),
            '+' => TokenKind::Plus,
            '-' => TokenKind::Minus,
            '*' => TokenKind::Star,
            '/' => TokenKind::Slash,
            '(' => TokenKind::LParen,
            ')' => TokenKind::RParen,
            '=' => TokenKind::Equal,
            ';' => TokenKind::Semicolon,
            _ => return Err(LexError::UnexpectedChar { ch, pos: self.pos }),
        };
        // ここに来るのは 1 文字の記号だけ
        self.advance();
        Ok(kind)
    }

    fn read_number(&mut self) -> TokenKind {
        let start = self.pos;
        self.skip_digits();
        if self.peek(0) == Some('.') {
            self.advance();
            self.skip_digits();
        }
        let text: String = self.chars[start..self.pos].iter().collect();
        // 数字と小数点 1 つだけで、数字は必ず 1 つ以上あるので失敗しない
        TokenKind::Number(text.parse().expect("数値として読める文字列"))
    }

    /// 変数名かキーワードを読む。
    fn read_name(&mut self) -> TokenKind {
        let start = self.pos;
        while self.peek(0).is_some_and(is_name_part) {
            self.advance();
        }
        let name: String = self.chars[start..self.pos].iter().collect();
        match name.as_str() {
            "let" => TokenKind::Let,
            _ => TokenKind::Identifier(name),
        }
    }

    fn skip_digits(&mut self) {
        while self.is_digit(0) {
            self.advance();
        }
    }

    /// 空白を読み飛ばし、その中に改行があったかを返す。
    fn skip_whitespace(&mut self) -> bool {
        let mut newline = false;
        while let Some(ch) = self.peek(0)
            && ch.is_whitespace()
        {
            // JS が改行として扱う 4 文字
            newline |= matches!(ch, '\n' | '\r' | '\u{2028}' | '\u{2029}');
            self.advance();
        }
        newline
    }

    /// 1 文字進む。`pos` を書き換えるのはここだけ。
    fn advance(&mut self) {
        self.pos += 1;
    }

    /// 位置を進めずに、`offset` 文字先を見る。
    fn peek(&self, offset: usize) -> Option<char> {
        self.chars.get(self.pos + offset).copied()
    }

    fn is_digit(&self, offset: usize) -> bool {
        self.peek(offset).is_some_and(|ch| ch.is_ascii_digit())
    }
}

/// 名前の 1 文字目に使える文字か。日本語なども使える。
fn is_name_start(ch: char) -> bool {
    ch.is_alphabetic() || ch == '_' || ch == '$'
}

/// 名前の 2 文字目以降に使える文字か。1 文字目と違い、数字も使える。
fn is_name_part(ch: char) -> bool {
    is_name_start(ch) || ch.is_numeric()
}
