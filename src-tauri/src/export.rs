//! Saves a chat export to a file the user picked. The page never names a path: it asks for a save dialog and then
//! streams bytes to whatever that dialog returned.
use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::PathBuf;
use std::sync::Mutex;

use tauri::ipc::{InvokeBody, Request};
use tauri::State;
use tauri_plugin_dialog::DialogExt;

struct Active {
    writer: BufWriter<File>,
    path: PathBuf,
}

#[derive(Default)]
pub struct ExportState(Mutex<Option<Active>>);

/// Shows the save dialog and opens the chosen file. Returns the file name chosen, or `None` if the user cancelled.
#[tauri::command]
pub async fn chat_export_begin(
    app: tauri::AppHandle,
    state: State<'_, ExportState>,
    default_name: String,
) -> Result<Option<String>, String> {
    let picked = app
        .dialog()
        .file()
        .add_filter("Arsip ZIP", &["zip"])
        .set_file_name(&default_name)
        .blocking_save_file();
    let Some(picked) = picked else { return Ok(None) };
    let path = picked.into_path().map_err(|e| e.to_string())?;

    let file = File::create(&path).map_err(|e| e.to_string())?;
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();

    let mut slot = state.0.lock().map_err(|e| e.to_string())?;
    if let Some(old) = slot.take() {
        drop(old.writer);
        let _ = fs::remove_file(old.path);
    }
    *slot = Some(Active { writer: BufWriter::with_capacity(1 << 20, file), path });
    Ok(Some(name))
}

/// The chunk travels as the raw request body, not as a JSON array of numbers.
#[tauri::command]
pub fn chat_export_write(state: State<'_, ExportState>, request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected raw bytes".into());
    };
    let mut slot = state.0.lock().map_err(|e| e.to_string())?;
    let active = slot.as_mut().ok_or("no export in progress")?;
    active.writer.write_all(bytes).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn chat_export_finish(state: State<'_, ExportState>) -> Result<(), String> {
    let mut slot = state.0.lock().map_err(|e| e.to_string())?;
    let mut active = slot.take().ok_or("no export in progress")?;
    active.writer.flush().map_err(|e| e.to_string())?;
    active.writer.get_ref().sync_all().map_err(|e| e.to_string())
}

/// Closes and deletes the half-written file.
#[tauri::command]
pub fn chat_export_abort(state: State<'_, ExportState>) -> Result<(), String> {
    let mut slot = state.0.lock().map_err(|e| e.to_string())?;
    if let Some(active) = slot.take() {
        drop(active.writer);
        let _ = fs::remove_file(active.path);
    }
    Ok(())
}
