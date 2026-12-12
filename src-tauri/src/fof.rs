// FOF Music, 2026-12-12. The remote library gets no native bridge or credentials.
// only_ui in lib.rs and the capability list allow only the bundled player and mini.
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

const LIBRARY: &str = "https://medfofana9-web.github.io/cadence/#/songs";
const LABEL: &str = "fof-library";

fn show(app: &AppHandle) -> Result<(), String> {
    let window = if let Some(window) = app.get_webview_window(LABEL) {
        window
    } else {
        let url = LIBRARY.parse().map_err(|_| "Invalid library address")?;
        WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(url))
            .title("FOF Music • Personal library")
            .inner_size(1120., 800.)
            .min_inner_size(420., 580.)
            .on_navigation(|u| {
                u.scheme() == "https"
                    && u.host_str() == Some("medfofana9-web.github.io")
                    && u.port().is_none()
                    && u.path().starts_with("/cadence/")
            })
            .build()
            .map_err(|e| e.to_string())?
    };
    window.unminimize().map_err(|e| e.to_string())?;
    window.show().map_err(|e| e.to_string())?;
    window.set_focus().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn open_fof_library(app: AppHandle) -> Result<(), String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    let handle = app.clone();
    app.run_on_main_thread(move || {
        let _ = tx.send(show(&handle));
    })
    .map_err(|e| e.to_string())?;
    rx.await.map_err(|_| "The library window did not respond".to_string())?
}
