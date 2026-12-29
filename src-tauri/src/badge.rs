//! The unread mark on the icons: a number over the taskbar button and a dot on the tray icon.
use tauri::image::Image;

#[tauri::command]
pub fn set_unread_badge(window: tauri::WebviewWindow, overlay: Option<Vec<u8>>, size: u32) -> Result<(), String> {
    if overlay.as_ref().is_some_and(|rgba| rgba.len() as u64 != u64::from(size) * u64::from(size) * 4) {
        return Err("BAD_IMAGE".into());
    }

    if let Some(tray) = tauri::Manager::app_handle(&window).tray_by_id("main-tray") {
        let bytes: &[u8] = if overlay.is_some() {
            include_bytes!("../icons/tray-unread.png")
        } else {
            include_bytes!("../icons/tray.png")
        };
        let icon = Image::from_bytes(bytes).map_err(|e| e.to_string())?;
        tray.set_icon(Some(icon)).map_err(|e| e.to_string())?;
    }

    // Fails while the window has no taskbar button (hidden in the tray): the page sends it again when the window is back.
    let _ = window.set_overlay_icon(overlay.map(|rgba| Image::new_owned(rgba, size, size)));
    Ok(())
}
