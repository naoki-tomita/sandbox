use js_engine::ast::{BinaryOp, Expr, Stmt, UnaryOp};
use js_engine::lexer::{LexError, TokenKind};
use js_engine::parser::{ParseError, parse};

/// 文の並びを読み、それぞれを S 式の文字列にして返す。
fn sexprs(source: &str) -> Vec<String> {
    parse(source)
        .unwrap()
        .iter()
        .map(|stmt| stmt.to_string())
        .collect()
}

/// 文が 1 つだけのソースを読み、S 式の文字列にして返す。
fn sexpr(source: &str) -> String {
    let stmts = sexprs(source);
    assert_eq!(stmts.len(), 1, "文は 1 つのはず: {stmts:?}");
    stmts[0].clone()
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
        [Stmt::Expr(Expr::Binary {
            op: BinaryOp::Add,
            left: Box::new(Expr::Number(1.0)),
            right: Box::new(Expr::Unary {
                op: UnaryOp::Minus,
                operand: Box::new(Expr::Number(2.0)),
            }),
        })]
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

// --- 代入 ---

#[test]
fn 変数に代入できる() {
    assert_eq!(sexpr("x = 1"), "(= x 1)");
    assert_eq!(sexpr("x\n= 1"), "(= x 1)");
}

#[test]
fn 代入はほかの演算子より後にまとまる() {
    assert_eq!(sexpr("x = 1 + 2 * 3"), "(= x (+ 1 (* 2 3)))");
    assert_eq!(sexpr("1 + (x = 2)"), "(+ 1 (= x 2))");
}

#[test]
fn 代入は右からまとまる() {
    assert_eq!(sexpr("x = y = 1"), "(= x (= y 1))");
    assert_eq!(sexpr("let x = y = 1"), "(let x (= y 1))");
}

#[test]
fn 括弧で囲んだ変数にも代入できる() {
    assert_eq!(sexpr("(x) = 1"), "(= x 1)");
}

// --- 文 ---

#[test]
fn letの文を読める() {
    assert_eq!(sexpr("let x = 1 + 2"), "(let x (+ 1 2))");
    assert_eq!(sexpr("let x"), "(let x)");
}

#[test]
fn 変数を式の中で使える() {
    assert_eq!(sexpr("x + y * 2"), "(+ x (* y 2))");
    assert_eq!(sexpr("-x"), "(- x)");
}

#[test]
fn 文はセミコロンか改行で区切る() {
    assert_eq!(sexprs("let x = 1; x"), ["(let x 1)", "x"]);
    assert_eq!(sexprs("let x = 1\nx"), ["(let x 1)", "x"]);
    assert_eq!(sexprs("let x = 1;\nx;"), ["(let x 1)", "x"]);
}

#[test]
fn 次の行につながるときは改行で区切らない() {
    assert_eq!(sexpr("1\n- 2"), "(- 1 2)");
    assert_eq!(sexpr("let x\n= 1"), "(let x 1)");
}

#[test]
fn 空のソースや余分なセミコロンからは文ができない() {
    assert!(sexprs("").is_empty());
    assert_eq!(sexprs(";;1;;2;"), ["1", "2"]);
}

// --- エラー ---

#[test]
fn 途中で終わる式はエラーになる() {
    assert_eq!(unexpected("1 +"), (TokenKind::Eof, 3));
    assert_eq!(unexpected("(1"), (TokenKind::Eof, 2));
}

#[test]
fn 値が来るはずの場所に別のものがあるとエラーになる() {
    assert_eq!(unexpected("* 1"), (TokenKind::Star, 0));
    assert_eq!(unexpected("()"), (TokenKind::RParen, 1));
}

#[test]
fn 文の後ろに余りがあるとエラーになる() {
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

#[test]
fn letの書き方が正しくないとエラーになる() {
    assert_eq!(unexpected("let"), (TokenKind::Eof, 3));
    assert_eq!(unexpected("let 1"), (TokenKind::Number(1.0), 4));
    assert_eq!(unexpected("let x ="), (TokenKind::Eof, 7));
}

#[test]
fn 変数でないものには代入できない() {
    assert_eq!(unexpected("1 = 2"), (TokenKind::Equal, 2));
    assert_eq!(unexpected("1 + x = 2"), (TokenKind::Equal, 6));
    assert_eq!(unexpected("-x = 1"), (TokenKind::Equal, 3));
    assert_eq!(unexpected("(x = 1) = 2"), (TokenKind::Equal, 8));
}

#[test]
fn 代入する値がないとエラーになる() {
    assert_eq!(unexpected("x ="), (TokenKind::Eof, 3));
}

#[test]
fn 改行もセミコロンもなく文が続くとエラーになる() {
    assert_eq!(unexpected("let x = 1 let y = 2"), (TokenKind::Let, 10));
}

#[test]
fn 同じ名前を2回宣言するとエラーになる() {
    match parse("let x = 1; let x = 2") {
        Err(ParseError::AlreadyDeclared(token)) => {
            assert_eq!(token.kind, TokenKind::Identifier("x".into()));
            assert_eq!(token.start, 15);
        }
        other => panic!("エラーになるはず: {other:?}"),
    }
}
