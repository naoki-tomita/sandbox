use std::process::ExitCode;

use js_engine::interpreter::run;
use js_engine::parser::parse;

/// 引数のコードを実行し、結果を表示する。
fn main() -> ExitCode {
    let Some(source) = std::env::args().nth(1) else {
        eprintln!("使い方: js-engine '<コード>'");
        return ExitCode::FAILURE;
    };

    let program = match parse(&source) {
        Ok(program) => program,
        Err(error) => {
            eprintln!("構文エラー: {error:?}");
            return ExitCode::FAILURE;
        }
    };
    match run(&program) {
        Ok(value) => {
            if let Some(value) = value {
                println!("{value}");
            }
            ExitCode::SUCCESS
        }
        Err(error) => {
            eprintln!("実行エラー: {error:?}");
            ExitCode::FAILURE
        }
    }
}
