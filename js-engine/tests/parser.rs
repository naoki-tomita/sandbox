use js_engine::ast::{BinaryOp, Expr, UnaryOp};
use js_engine::lexer::{LexError, TokenKind};
use js_engine::parser::{ParseError, parse};

/// 式を読み、AST を S 式の文字列にして返す。
fn sexpr(source: &str) -> String {
    parse(source).unwrap().to_string()
}

/// 構文エラーになったトークンの種類と、その開始位置を返す。
fn unexpected(source: &str) -> (TokenKind, usize) {
    match parse(source) {
        Err(ParseError::UnexpectedToken(token)) => (token.kind, token.start),
        other => panic!("構文エラーになるはず: {other:?}"),
    }
}

// --- AST ---

#[test]
fn astの型で組み立てる() {
    // ほかのテストは S 式で比べるので、型そのものはここで確かめる
    assert_eq!(
        parse("1 + -2").unwrap(),
        Expr::Binary {
            op: BinaryOp::Add,
            left: Box::new(Expr::Number(1.0)),
            right: Box::new(Expr::Unary {
                op: UnaryOp::Minus,
                operand: Box::new(Expr::Number(2.0)),
            }),
        }
    );
}

#[test]
fn 数値だけでも式になる() {
    assert_eq!(sexpr("1.5"), "1.5");
}

// --- 二項演算子 ---

#[test]
fn 四則演算を読める() {
    assert_eq!(sexpr("1 + 2"), "(+ 1 2)");
    assert_eq!(sexpr("1 - 2"), "(- 1 2)");
    assert_eq!(sexpr("1 * 2"), "(* 1 2)");
    assert_eq!(sexpr("1 / 2"), "(/ 1 2)");
}

#[test]
fn 掛け算と割り算は足し算と引き算より先にまとまる() {
    assert_eq!(sexpr("1 + 2 * 3"), "(+ 1 (* 2 3))");
    assert_eq!(sexpr("1 * 2 + 3"), "(+ (* 1 2) 3)");
    assert_eq!(sexpr("1 - 2 / 3 + 4"), "(+ (- 1 (/ 2 3)) 4)");
}

#[test]
fn 同じ強さの演算子は左からまとまる() {
    assert_eq!(sexpr("1 - 2 - 3"), "(- (- 1 2) 3)");
    assert_eq!(sexpr("1 / 2 * 3"), "(* (/ 1 2) 3)");
}

#[test]
fn 式の途中で改行できる() {
    assert_eq!(sexpr("1 +\n2"), "(+ 1 2)");
}

// --- 括弧 ---

#[test]
fn 括弧の中が先にまとまる() {
    assert_eq!(sexpr("(1 + 2) * 3"), "(* (+ 1 2) 3)");
    assert_eq!(sexpr("1 - (2 - 3)"), "(- 1 (- 2 3))");
}

#[test]
fn 余分な括弧はastに残らない() {
    assert_eq!(sexpr("((1))"), "1");
}

// --- 単項演算子 ---

#[test]
fn 値の前の符号は単項演算子になる() {
    assert_eq!(sexpr("-1"), "(- 1)");
    assert_eq!(sexpr("+1"), "(+ 1)");
    assert_eq!(sexpr("1 - -2"), "(- 1 (- 2))");
    assert_eq!(sexpr("-(1 + 2)"), "(- (+ 1 2))");
}

#[test]
fn 単項演算子は二項演算子より先にまとまる() {
    assert_eq!(sexpr("-1 + 2"), "(+ (- 1) 2)");
    assert_eq!(sexpr("-1 * 2"), "(* (- 1) 2)");
    assert_eq!(sexpr("1 * -2"), "(* 1 (- 2))");
}

#[test]
fn 単項演算子は重ねられる() {
    // 空白のない `--1` は、JS ではデクリメント演算子なので別物
    assert_eq!(sexpr("- -1"), "(- (- 1))");
}

// --- エラー ---

#[test]
fn 途中で終わる式はエラーになる() {
    assert_eq!(unexpected(""), (TokenKind::Eof, 0));
    assert_eq!(unexpected("1 +"), (TokenKind::Eof, 3));
    assert_eq!(unexpected("(1"), (TokenKind::Eof, 2));
}

#[test]
fn 値が来るはずの場所に別のものがあるとエラーになる() {
    assert_eq!(unexpected("* 1"), (TokenKind::Star, 0));
    assert_eq!(unexpected("()"), (TokenKind::RParen, 1));
}

#[test]
fn 式の後ろに余りがあるとエラーになる() {
    assert_eq!(unexpected("1 2"), (TokenKind::Number(2.0), 2));
    assert_eq!(unexpected(".55.55"), (TokenKind::Number(0.55), 3));
    assert_eq!(unexpected("1)"), (TokenKind::RParen, 1));
}

#[test]
fn 字句解析のエラーも返す() {
    assert_eq!(
        parse("1 + @"),
        Err(ParseError::Lex(LexError::UnexpectedChar {
            ch: '@',
            pos: 4
        }))
    );
}

#[test]
fn エラーが複数あるときは先にあるほうを返す() {
    assert_eq!(unexpected("1 2 @"), (TokenKind::Number(2.0), 2));
}
