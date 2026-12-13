//! Single-use WebAssembly bridge. All source and diagnostics are UTF-8.
//! The calling worker owns one instance and destroys it after every evaluation.
#[allow(dead_code)]
mod core;
use micro_axiom_0::repl::run_repl;
use std::cell::RefCell;
use std::io::{self, Write};

const MAX_INPUT: usize = 32 * 1024;
const MAX_OUTPUT: usize = 512 * 1024;
thread_local! {
    static INPUT: RefCell<[u8; MAX_INPUT]> = const { RefCell::new([0; MAX_INPUT]) };
    static OUTPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

#[derive(Default)]
struct Bounded(Vec<u8>);

impl Write for Bounded {
    fn write(&mut self, data: &[u8]) -> io::Result<usize> {
        if data.len() > MAX_OUTPUT - self.0.len() {
            return Err(io::Error::other("El resultado supera los 512 KiB."));
        }
        self.0.extend_from_slice(data);
        Ok(data.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

fn evaluate(tool: u32, text: &str) -> Result<Vec<u8>, String> {
    let mut buffer = Bounded::default();
    match tool {
        0 => {
            run_repl(text.as_bytes(), &mut buffer).map_err(|e| e.to_string())?;
            let result = String::from_utf8(buffer.0).map_err(|e| e.to_string())?;
            let mut rows = Vec::new();
            for line in result.lines().skip(2) {
                let row = line.trim_start_matches("> ");
                if row.starts_with("Syntax error:")
                    || row.starts_with("Lexical error:")
                    || row.starts_with("Type error in let:")
                    || row.starts_with("Inference error in let:")
                    || row.starts_with("Elaboration error:")
                {
                    return Err(row.to_string());
                }
                if !row.is_empty() {
                    rows.push(row);
                }
            }
            if rows.is_empty() {
                return Err("Escribe una expresión de AXIOM-0.".to_string());
            }
            Ok(rows.join("\n").into_bytes())
        }
        1 => {
            let program = core::parser::parse_program(text)?;
            if program.items.is_empty() {
                return Err("Escribe una declaración de Anvil.".to_string());
            }
            let types = core::typechecker::check_program(&program);
            if !types.errors.is_empty() {
                return Err(types
                    .errors
                    .iter()
                    .take(10)
                    .map(|error| format!("{}: {}", error.location, error.message))
                    .collect::<Vec<_>>()
                    .join("\n"));
            }
            serde_json::to_writer_pretty(&mut buffer, &program).map_err(|e| e.to_string())?;
            Ok(buffer.0)
        }
        _ => Err("Herramienta desconocida.".to_string()),
    }
}

// SAFETY: Each export has a distinct b60_ name. The worker writes only inside the
// fixed input array while no Rust borrow is live and reads only returned bytes.
#[unsafe(no_mangle)]
pub extern "C" fn b60_input() -> *mut u8 {
    INPUT.with_borrow_mut(|b| b.as_mut_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn b60_capacity() -> usize {
    MAX_INPUT
}

#[unsafe(no_mangle)]
pub extern "C" fn b60_output() -> *const u8 {
    OUTPUT.with_borrow(|b| b.as_ptr())
}

// Positive result = valid output byte count. Negative = diagnostic byte count.
#[unsafe(no_mangle)]
pub extern "C" fn b60_run(tool: u32, length: usize) -> i32 {
    let result = INPUT.with_borrow(|b| {
        let bytes = b.get(..length).ok_or("El código supera los 32 KiB.")?;
        let source = std::str::from_utf8(bytes).map_err(|e| e.to_string())?;
        evaluate(tool, source)
    });
    let (bytes, sign) = match result {
        Ok(bytes) => (bytes, 1),
        Err(error) => (error.into_bytes(), -1),
    };
    let length = bytes.len() as i32;
    OUTPUT.with_borrow_mut(|output| *output = bytes);
    sign * length
}
