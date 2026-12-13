//! iPhone stand-in for `tray.rs`. There is no tray on iOS: the app is always on screen or in the
//! background, and Control Center / the lock screen (media_ios.rs) are the playback controls.
//! Same public API, so every call site stays as it is.

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{AppHandle, Emitter};

static LAST_VISIBLE: AtomicBool = AtomicBool::new(true);

/// No tray to come back from, so the window must never close to one.
pub fn available() -> bool {
    false
}

pub fn set_available(_val: bool) {}

pub fn init(_app: &AppHandle) -> tauri::Result<()> {
    Ok(())
}

pub fn set_playing(_app: &AppHandle, _playing: bool) {}

pub fn set_icon(_app: &AppHandle, _icon: &tauri::image::Image<'_>) {}

/// The one window is always the one showing.
pub fn show_main(app: &AppHandle) {
    set_main_visible(app, true);
}

pub fn set_main_visible(app: &AppHandle, visible: bool) {
    LAST_VISIBLE.store(visible, Ordering::Relaxed);
    let _ = app.emit_to("main", "ui-visible", visible);
}

pub fn sync_main_visible(_window: &tauri::Window) {}
