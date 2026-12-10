#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{fs, io::Write, path::{Path, PathBuf}};
use tauri::{ipc::{InvokeBody, Request, Response}, http::HeaderMap};

/// The window may only touch document files, whatever the page asks for.
fn document(path: &str) -> Result<PathBuf, String> {
    let p = Path::new(path);
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    if p.is_absolute() && ["docx", "html", "htm", "txt"].contains(&ext.as_str()) {
        Ok(p.to_path_buf())
    } else {
        Err("This type of file is not supported.".into())
    }
}

#[tauri::command(async)]
fn read_file(path: String) -> Result<Response, String> {
    fs::read(document(&path)?).map(Response::new).map_err(|e| format!("The file could not be opened. {e}"))
}

fn header_path(h: &HeaderMap) -> Result<String, String> {
    let raw = h.get("x-path").and_then(|v| v.to_str().ok()).ok_or("No file name was given.")?;
    let b = raw.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        match (b[i], b.get(i + 1..i + 3).and_then(|h| std::str::from_utf8(h).ok()).and_then(|h| u8::from_str_radix(h, 16).ok())) {
            (b'%', Some(v)) => { out.push(v); i += 3 }
            (c, _) => { out.push(c); i += 1 }
        }
    }
    String::from_utf8(out).map_err(|e| e.to_string())
}

/// Writes next to the target first and then swaps, so a power cut cannot leave half a document.
#[tauri::command(async)]
fn write_file(request: Request<'_>) -> Result<(), String> {
    let path = document(&header_path(request.headers())?)?;
    let InvokeBody::Raw(data) = request.body() else { return Err("Nothing to save.".into()) };
    let mut tmp = path.clone().into_os_string();
    tmp.push(".saving");
    let tmp = PathBuf::from(tmp);
    let done = fs::File::create(&tmp)
        .and_then(|mut f| { f.write_all(data)?; f.sync_all() })
        .and_then(|_| fs::rename(&tmp, &path));
    done.map_err(|e| { let _ = fs::remove_file(&tmp); e.to_string() })
}

/// The document passed by "Open with" in Explorer.
#[tauri::command]
fn startup_file() -> Option<String> {
    let arg = std::env::args().nth(1)?;
    let full = std::path::absolute(arg).ok()?;
    document(full.to_str()?).ok().filter(|p| p.is_file()).map(|p| p.to_string_lossy().into_owned())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![read_file, write_file, startup_file])
        .run(tauri::generate_context!())
        .expect("Ink Word could not start");
}
