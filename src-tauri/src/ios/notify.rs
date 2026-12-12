//! iPhone stand-in for `notify.rs`. Track-change toasts are a desktop preference; on iPhone the
//! lock screen already shows the song (media_ios.rs).

use tauri::AppHandle;

pub fn track_changed(_app: &AppHandle, _title: &str, _artists: &str, _even_focused: bool) {}

pub fn action(_app: &AppHandle, _title: &str, _body: &str) {}
