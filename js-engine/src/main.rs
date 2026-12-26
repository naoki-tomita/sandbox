use std::process::ExitCode;

use js_engine::interpreter::eval;
use js_engine::parser::parse;

/// 引数のコードを実行し、結果を表示する。
fn main() -> ExitCode {
    let Some(source) = std::env::args().nth(1) else {
        eprintln!("使い方: js-engine '<コード>'");
        return ExitCode::FAILURE;
    };

    let expr = match parse(&source) {
        Ok(expr) => expr,
        Err(error) => {
            eprintln!("構文エラー: {error:?}");
            return ExitCode::FAILURE;
        }
    };
    match eval(&expr) {
        Ok(value) => {
            println!("{value}");
            ExitCode::SUCCESS
        }
        Err(error) => {
            eprintln!("実行エラー: {error:?}");
            ExitCode::FAILURE
        }
    }
}
