mod badge;
mod capture;
mod export;
mod hello;
mod memory;
mod notifications;
mod update;
mod vault;

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::NewWindowResponse,
    AppHandle, Manager, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_opener::OpenerExt;

const MAIN_WINDOW: &str = "main";

/// Runs before any page script. tweb keeps its MTProto SharedWorker alive across document loads;
/// in WebView2 a reloaded document then never gets an answer from it and stays blank until the app
/// restarts. tweb's own `noSharedWorker` flag runs the worker per page instead, and survives reloads.
/// The flag is read from localStorage (`experimental_flags`) by tweb's `@config/flags`.
const TWEB_FLAGS_SCRIPT: &str = r#"
try {
  const key = 'experimental_flags';
  const flags = JSON.parse(localStorage.getItem(key) || '[]');
  if (Array.isArray(flags) && !flags.includes('noSharedWorker')) {
    flags.push('noSharedWorker');
    localStorage.setItem(key, JSON.stringify(flags));
  }
} catch (_) {}
"#;

/// Hosts that are allowed to load inside the app window.
/// Everything else (http/https) is opened in the system browser.
fn is_internal(url: &tauri::Url) -> bool {
    match url.scheme() {
        "tauri" | "blob" | "data" | "about" => true,
        "http" | "https" => matches!(
            url.host_str(),
            Some("tauri.localhost") | Some("127.0.0.1") | Some("localhost")
        ),
        // A file dropped where the page takes none would otherwise open in place of the app.
        "file" => false,
        _ => true,
    }
}

fn open_external(app: &AppHandle, url: &tauri::Url) {
    if matches!(url.scheme(), "http" | "https" | "mailto") {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
}

pub(crate) fn show_main_window(app: &AppHandle) {
    memory::set_low(app, false);
    if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        let _ = window.eval("window.dispatchEvent(new Event('focus'));");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![vault::vault_wrap_key, vault::vault_unwrap_key, capture::set_capture_protection, hello::hello_available, hello::hello_verify, export::chat_export_begin, export::chat_export_write, export::chat_export_finish, export::chat_export_abort, update::update_check, update::update_install, notifications::tele_notify_show, badge::set_unread_badge])
        .manage(export::ExportState::default())
        .manage(update::PendingUpdate::default())
        // Must be the first plugin: a second launch focuses the existing window.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let handle = app.handle().clone();
            let nav_handle = handle.clone();
            let new_window_handle = handle.clone();

            let window_config = app.config().app.windows[0].clone();
            let init_script = format!(
                "{}\nwindow.__TELE_APP_VERSION__ = {:?};",
                TWEB_FLAGS_SCRIPT,
                env!("CARGO_PKG_VERSION")
            );
            WebviewWindowBuilder::from_config(app.handle(), &window_config)?
                .initialization_script(init_script)
                .on_navigation(move |url| {
                    if is_internal(url) {
                        true
                    } else {
                        open_external(&nav_handle, url);
                        false
                    }
                })
                .on_new_window(move |url, _features| {
                    open_external(&new_window_handle, &url);
                    NewWindowResponse::Deny
                })
                .build()?;

            let show = MenuItem::with_id(app, "show", "Buka Tele Messenger", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Keluar", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;

            TrayIconBuilder::with_id("main-tray")
                .icon(tauri::image::Image::from_bytes(include_bytes!("../icons/tray.png"))?)
                .tooltip("Tele Messenger")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => show_main_window(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                })
                .build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the window hides it to the tray; "Keluar" in the tray menu quits.
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == MAIN_WINDOW {
                    api.prevent_close();
                    let _ = window.hide();
                    memory::set_low(window.app_handle(), true);
                    if let Some(webview) = window.app_handle().get_webview_window(MAIN_WINDOW) {
                        // A hidden window must count as idle so notifications keep showing for the chat left open.
                        let _ = webview.eval("window.dispatchEvent(new Event('blur'));");
                    }
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Tele Messenger");
}
