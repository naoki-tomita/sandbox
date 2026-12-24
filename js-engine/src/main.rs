use std::process::ExitCode;

use js_engine::lexer::{Lexer, TokenKind};

/// 引数のコードをトークンに区切って表示する。
fn main() -> ExitCode {
    let Some(source) = std::env::args().nth(1) else {
        eprintln!("使い方: js-engine '<コード>'");
        return ExitCode::FAILURE;
    };

    let mut lexer = Lexer::new(&source);
    loop {
        match lexer.next_token() {
            Ok(token) => {
                println!("{token:?}");
                if token.kind == TokenKind::Eof {
                    return ExitCode::SUCCESS;
                }
            }
            Err(error) => {
                eprintln!("{error:?}");
                return ExitCode::FAILURE;
            }
        }
    }
}
