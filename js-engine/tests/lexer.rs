use js_engine::lexer::{
    LexError, Lexer, Token,
    TokenKind::{self, *},
};

/// `Eof` が出るまで読み、すべてのトークンを返す（`Eof` も含む）。
fn tokenize(source: &str) -> Result<Vec<Token>, LexError> {
    let mut lexer = Lexer::new(source);
    let mut tokens = Vec::new();
    loop {
        let token = lexer.next_token()?;
        let is_eof = token.kind == Eof;
        tokens.push(token);
        if is_eof {
            return Ok(tokens);
        }
    }
}

/// 位置や改行を気にしないテスト用に、種類だけを返す。
fn kinds(source: &str) -> Vec<TokenKind> {
    tokenize(source)
        .unwrap()
        .into_iter()
        .map(|t| t.kind)
        .collect()
}

// --- 基本 ---

#[test]
fn 四則演算の式をトークンに区切る() {
    assert_eq!(
        kinds("1 + 2 * 3"),
        [Number(1.0), Plus, Number(2.0), Star, Number(3.0), Eof]
    );
}

#[test]
fn 記号をすべて読める() {
    assert_eq!(
        kinds("+-*/()"),
        [Plus, Minus, Star, Slash, LParen, RParen, Eof]
    );
}

#[test]
fn 空白がなくても区切れる() {
    assert_eq!(
        kinds("(1+2)"),
        [LParen, Number(1.0), Plus, Number(2.0), RParen, Eof]
    );
}

#[test]
fn 空のソースや空白だけのソースはeofになる() {
    assert_eq!(kinds(""), [Eof]);
    assert_eq!(kinds(" \t\r\n"), [Eof]);
}

#[test]
fn eofの後も何度でもeofを返す() {
    let mut lexer = Lexer::new("1");
    assert_eq!(lexer.next_token().unwrap().kind, Number(1.0));
    assert_eq!(lexer.next_token().unwrap().kind, Eof);
    assert_eq!(lexer.next_token().unwrap().kind, Eof);
}

// --- 数値 ---

#[test]
fn 複数桁の整数と小数を読める() {
    assert_eq!(kinds("123"), [Number(123.0), Eof]);
    assert_eq!(kinds("3.25"), [Number(3.25), Eof]);
}

#[test]
fn 小数点の前後どちらかは省略できる() {
    assert_eq!(kinds(".5"), [Number(0.5), Eof]);
    assert_eq!(kinds("5."), [Number(5.0), Eof]);
}

#[test]
fn 負の数は符号と数値の2つに分かれる() {
    // 符号として扱うのはパーサーの仕事。ここで -2 にまとめると `1 -2` が引き算にならない
    assert_eq!(kinds("1 -2"), [Number(1.0), Minus, Number(2.0), Eof]);
}

// --- 名前とキーワード ---

#[test]
fn 変数名を読める() {
    assert_eq!(
        kinds("x foo_1 $ 値"),
        [
            Identifier("x".into()),
            Identifier("foo_1".into()),
            Identifier("$".into()),
            Identifier("値".into()),
            Eof
        ]
    );
}

#[test]
fn letはキーワードになる() {
    assert_eq!(
        kinds("let x = 1;"),
        [
            Let,
            Identifier("x".into()),
            Equal,
            Number(1.0),
            Semicolon,
            Eof
        ]
    );
}

#[test]
fn letで始まる長い名前は変数名になる() {
    assert_eq!(kinds("letter"), [Identifier("letter".into()), Eof]);
}

// --- 位置と改行 ---

#[test]
fn トークンは位置と直前の改行の有無を持つ() {
    assert_eq!(
        tokenize("1 +\n 20").unwrap(),
        [
            Token {
                kind: Number(1.0),
                start: 0,
                end: 1,
                newline_before: false
            },
            Token {
                kind: Plus,
                start: 2,
                end: 3,
                newline_before: false
            },
            Token {
                kind: Number(20.0),
                start: 5,
                end: 7,
                newline_before: true
            },
            Token {
                kind: Eof,
                start: 7,
                end: 7,
                newline_before: false
            },
        ]
    );
}

#[test]
fn 末尾の改行はeofの直前の改行になる() {
    let tokens = tokenize("1\n").unwrap();
    assert_eq!(
        tokens[1],
        Token {
            kind: Eof,
            start: 2,
            end: 2,
            newline_before: true
        }
    );
}

// --- エラー ---

#[test]
fn 知らない文字は位置つきのエラーになる() {
    assert_eq!(
        tokenize("1 + @"),
        Err(LexError::UnexpectedChar { ch: '@', pos: 4 })
    );
    assert_eq!(
        tokenize("1 + 、"),
        Err(LexError::UnexpectedChar { ch: '、', pos: 4 })
    );
}

#[test]
fn 小数点だけでは数値にならない() {
    assert_eq!(
        tokenize("."),
        Err(LexError::UnexpectedChar { ch: '.', pos: 0 })
    );
}
