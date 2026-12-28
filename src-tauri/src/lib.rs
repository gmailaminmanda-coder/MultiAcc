use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs;
use std::path::PathBuf;
use sysinfo::{ProcessesToUpdate, System};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::DownloadEvent,
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl, WebviewWindowBuilder,
    WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

fn app_data(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn state_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app_data(app)?.join("state.json"))
}

fn safe_id(id: &str) -> String {
    id.chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect()
}

fn account_label(id: &str) -> String {
    format!("account-{}", safe_id(id))
}

#[tauri::command]
fn load_state(app: AppHandle) -> Result<String, String> {
    let path = state_path(&app)?;
    if path.exists() {
        fs::read_to_string(path).map_err(|e| e.to_string())
    } else {
        Ok(String::new())
    }
}

#[tauri::command]
fn save_state(app: AppHandle, json: String) -> Result<bool, String> {
    // Validate before writing so a corrupt payload cannot replace good state.
    serde_json::from_str::<serde_json::Value>(&json).map_err(|e| e.to_string())?;
    let path = state_path(&app)?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, json).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
async fn open_account(
    app: AppHandle,
    id: String,
    name: String,
    url: String,
    color: String,
    download_folder: String,
    separate_downloads: bool,
) -> Result<bool, String> {
    let label = account_label(&id);
    if let Some(window) = app.get_webview_window(&label) {
        let _ = window.show();
        let _ = window.unminimize();
        window.set_focus().map_err(|e| e.to_string())?;
        // Navigate only when a different URL was explicitly requested
        // (open-link-in-account); otherwise preserve the current page.
        if let Ok(parsed) = url.parse::<url::Url>() {
            if window.url().map(|u| u != parsed).unwrap_or(false) {
                let _ = window.navigate(parsed);
            }
        }
        return Ok(true);
    }

    let parsed = url
        .parse::<url::Url>()
        .map_err(|_| "Invalid account URL".to_string())?;
    if parsed.scheme() != "https" && parsed.scheme() != "http" {
        return Err("Only http/https account URLs are supported".into());
    }

    let profile_dir = app_data(&app)?.join("profiles").join(safe_id(&id));
    fs::create_dir_all(&profile_dir).map_err(|e| e.to_string())?;

    let download_root = if download_folder.trim().is_empty() {
        app.path()
            .download_dir()
            .unwrap_or_else(|_| app_data(&app).unwrap_or_else(|_| PathBuf::from(".")))
            .join("MultiAcc")
    } else {
        PathBuf::from(download_folder)
    };
    let account_downloads = if separate_downloads {
        download_root.join(safe_id(&id))
    } else {
        download_root
    };
    let _ = fs::create_dir_all(&account_downloads);

    let app_for_download = app.clone();
    let account_id_for_download = id.clone();
    let app_for_close = app.clone();
    let account_id_for_close = id.clone();
    let _ = color; // Reserved for per-window accent styling on Windows.

    let window = WebviewWindowBuilder::new(&app, &label, WebviewUrl::External(parsed))
        .title(format!("{name} — MultiAcc"))
        .inner_size(1100.0, 760.0)
        .min_inner_size(720.0, 520.0)
        .center()
        .data_directory(profile_dir)
        .on_download(move |_webview, event| {
            match event {
                DownloadEvent::Requested { url, destination } => {
                    let file_name = url
                        .path_segments()
                        .and_then(|mut s| s.next_back())
                        .filter(|s| !s.is_empty())
                        .unwrap_or("download")
                        .to_string();
                    *destination = account_downloads.join(file_name);
                }
                DownloadEvent::Finished { path, success, .. } => {
                    if success {
                        if let Some(path) = path {
                            let _ = app_for_download.emit(
                                "multiacc://download-finished",
                                serde_json::json!({
                                    "accountId": account_id_for_download,
                                    "path": path.to_string_lossy(),
                                }),
                            );
                        }
                    }
                }
                _ => {}
            }
            true
        })
        .build()
        .map_err(|e| e.to_string())?;

    window.on_window_event(move |event| {
        if let WindowEvent::Destroyed = event {
            let _ = app_for_close.emit("multiacc://account-closed", account_id_for_close.clone());
        }
    });
    Ok(true)
}

#[tauri::command]
fn close_account(app: AppHandle, id: String) -> bool {
    if let Some(window) = app.get_webview_window(&account_label(&id)) {
        let _ = window.close();
        true
    } else {
        false
    }
}

#[tauri::command]
fn focus_account(app: AppHandle, id: String) -> bool {
    if let Some(window) = app.get_webview_window(&account_label(&id)) {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
        true
    } else {
        false
    }
}

#[tauri::command]
fn list_open_accounts(app: AppHandle) -> Vec<String> {
    app.webview_windows()
        .keys()
        .filter_map(|label| label.strip_prefix("account-").map(|s| s.to_string()))
        .collect()
}

#[tauri::command]
fn tile_windows(app: AppHandle, layout: String, ids: Vec<String>) -> Result<bool, String> {
    let main = app
        .get_webview_window("main")
        .ok_or_else(|| "Main window not found".to_string())?;
    let monitor = main
        .current_monitor()
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Monitor not found".to_string())?;
    let scale = monitor.scale_factor();
    let size = monitor.size().to_logical::<f64>(scale);
    let pos = monitor.position().to_logical::<f64>(scale);
    // Leave room for the MultiAcc manager window on the side.
    let manager_width = 360.0;
    let area_x = pos.x + manager_width;
    let area_w = (size.width - manager_width).max(640.0);
    let area_h = size.height;

    let windows: Vec<_> = ids
        .iter()
        .filter_map(|id| app.get_webview_window(&account_label(id)))
        .collect();
    if windows.is_empty() {
        return Ok(false);
    }

    let (cols, rows) = match layout.as_str() {
        "single" | "focus" => (1, 1),
        "four" => (2, 2),
        _ => (2, 1),
    };
    for (i, window) in windows.iter().take(cols * rows).enumerate() {
        let col = (i % cols) as f64;
        let row = (i / cols) as f64;
        let w = area_w / cols as f64;
        let h = area_h / rows as f64;
        let _ = window.unminimize();
        let _ = window.set_position(LogicalPosition::new(area_x + col * w, pos.y + row * h));
        let _ = window.set_size(LogicalSize::new(w, h));
        let _ = window.show();
    }
    Ok(true)
}

#[tauri::command]
fn clear_account_data(app: AppHandle, id: String) -> Result<bool, String> {
    close_account(app.clone(), id.clone());
    let dir = app_data(&app)?.join("profiles").join(safe_id(&id));
    if dir.exists() {
        fs::remove_dir_all(dir).map_err(|e| e.to_string())?;
    }
    Ok(true)
}

#[tauri::command]
fn set_main_window_mode(app: AppHandle, mode: String) -> Result<bool, String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "Main window not found".to_string())?;
    match mode.as_str() {
        "mini" => {
            let _ = window.set_size(LogicalSize::new(112.0, 760.0));
        }
        "focus" => {
            let _ = window.maximize();
        }
        _ => {
            let _ = window.unmaximize();
            let _ = window.set_size(LogicalSize::new(1180.0, 760.0));
            let _ = window.center();
        }
    }
    let _ = window.set_focus();
    Ok(true)
}

#[tauri::command]
fn lock_app(app: AppHandle) -> bool {
    let _ = app.emit("multiacc://lock", ());
    true
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MemoryInfo {
    total_mb: u64,
    used_mb: u64,
    app_mb: u64,
}

#[tauri::command]
fn system_memory() -> MemoryInfo {
    let mut sys = System::new();
    sys.refresh_memory();
    sys.refresh_processes(ProcessesToUpdate::All, true);
    let current = sysinfo::get_current_pid().ok();
    let app_bytes: u64 = sys
        .processes()
        .values()
        .filter(|p| {
            current.map(|pid| p.pid() == pid).unwrap_or(false)
                || p.name()
                    .to_string_lossy()
                    .to_lowercase()
                    .contains("multiacc")
                || p.name()
                    .to_string_lossy()
                    .to_lowercase()
                    .contains("msedgewebview2")
        })
        .map(|p| p.memory())
        .sum();
    MemoryInfo {
        total_mb: sys.total_memory() / 1024 / 1024,
        used_mb: sys.used_memory() / 1024 / 1024,
        app_mb: app_bytes / 1024 / 1024,
    }
}

#[tauri::command]
fn hash_pin(pin: String) -> String {
    let mut hasher = Sha256::new();
    hasher.update(b"multiacc-pin-v1:");
    hasher.update(pin.as_bytes());
    format!("{:x}", hasher.finalize())
}

#[tauri::command]
fn paste_to_active_account(app: AppHandle, text: String) -> Result<bool, String> {
    // Put the text on the clipboard and focus the most recent account window.
    // Synthetic paste keystrokes are intentionally avoided; the user presses
    // Ctrl+V, which is safer across sites.
    use tauri_plugin_clipboard_manager::ClipboardExt;
    app.clipboard()
        .write_text(text)
        .map_err(|e| e.to_string())?;
    if let Some((_, window)) = app
        .webview_windows()
        .into_iter()
        .find(|(label, _)| label.starts_with("account-"))
    {
        let _ = window.show();
        let _ = window.set_focus();
        Ok(true)
    } else {
        Ok(false)
    }
}

fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    let launcher = Shortcut::new(Some(Modifiers::CONTROL), Code::KeyK);
                    let lock =
                        Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyL);
                    if shortcut == &launcher {
                        show_main(app);
                        let _ = app.emit("multiacc://launcher", ());
                    } else if shortcut == &lock {
                        let _ = app.emit("multiacc://lock", ());
                    }
                })
                .build(),
        )
        .setup(|app| {
            let handle = app.handle().clone();
            let _ = handle
                .global_shortcut()
                .register(Shortcut::new(Some(Modifiers::CONTROL), Code::KeyK));
            let _ = handle.global_shortcut().register(Shortcut::new(
                Some(Modifiers::CONTROL | Modifiers::SHIFT),
                Code::KeyL,
            ));

            let show = MenuItem::with_id(app, "show", "Open MultiAcc", true, None::<&str>)?;
            let launcher =
                MenuItem::with_id(app, "launcher", "Quick launcher", true, None::<&str>)?;
            let lock = MenuItem::with_id(app, "lock", "Lock", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &launcher, &lock, &quit])?;

            let mut tray = TrayIconBuilder::with_id("multiacc-tray")
                .tooltip("MultiAcc")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_main(app),
                    "launcher" => {
                        show_main(app);
                        let _ = app.emit("multiacc://launcher", ());
                    }
                    "lock" => {
                        let _ = app.emit("multiacc://lock", ());
                    }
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
                        show_main(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon().cloned() {
                tray = tray.icon(icon);
            }
            tray.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the manager hides it to the tray instead of quitting,
            // preserving account windows and sessions.
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            load_state,
            save_state,
            open_account,
            close_account,
            focus_account,
            list_open_accounts,
            tile_windows,
            clear_account_data,
            set_main_window_mode,
            lock_app,
            system_memory,
            hash_pin,
            paste_to_active_account
        ])
        .run(tauri::generate_context!())
        .expect("error while running MultiAcc");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn safe_ids_are_filesystem_safe() {
        assert_eq!(safe_id("../abc-123_X"), "abc-123_X");
        assert_eq!(account_label("a/b"), "account-ab");
    }

    #[test]
    fn pin_hash_is_stable_and_not_plaintext() {
        let hash = hash_pin("1234".into());
        assert_eq!(hash.len(), 64);
        assert_ne!(hash, "1234");
        assert_eq!(hash, hash_pin("1234".into()));
    }
}
