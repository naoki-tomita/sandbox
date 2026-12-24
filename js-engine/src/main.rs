use std::process::ExitCode;

use js_engine::parser::parse;

/// 引数のコードを読み、AST を S 式で表示する。
fn main() -> ExitCode {
    let Some(source) = std::env::args().nth(1) else {
        eprintln!("使い方: js-engine '<コード>'");
        return ExitCode::FAILURE;
    };

    match parse(&source) {
        Ok(expr) => {
            println!("{expr}");
            ExitCode::SUCCESS
        }
        Err(error) => {
            eprintln!("{error:?}");
            ExitCode::FAILURE
        }
    }
}
