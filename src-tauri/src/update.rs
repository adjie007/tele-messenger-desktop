use serde::Serialize;
use std::sync::Mutex;
use tauri::{AppHandle, State};
use tauri_plugin_updater::{Update, UpdaterExt};

#[derive(Default)]
pub struct PendingUpdate(pub Mutex<Option<Update>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub version: String,
    pub current_version: String,
    pub notes: Option<String>,
}

type Result<T> = std::result::Result<T, String>;

#[tauri::command]
pub async fn update_check(app: AppHandle, pending: State<'_, PendingUpdate>) -> Result<Option<UpdateInfo>> {
    let update = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?;
    let info = update.as_ref().map(|update| UpdateInfo {
        version: update.version.clone(),
        current_version: update.current_version.clone(),
        notes: update.body.clone(),
    });
    *pending.0.lock().map_err(|_| "LOCKED".to_string())? = update;
    Ok(info)
}

#[tauri::command]
pub async fn update_install(_app: AppHandle, pending: State<'_, PendingUpdate>) -> Result<()> {
    let update = {
        let mut guard = pending.0.lock().map_err(|_| "LOCKED".to_string())?;
        guard.take().ok_or_else(|| "NO_UPDATE".to_string())?
    };
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "windows"))]
    _app.restart();
    Ok(())
}
