//! iPhone stand-in for `appicon.rs`. iOS takes alternate icons only from the bundle
//! (`setAlternateIconName`), never from a picked file, so the custom icon is a desktop feature.

use std::path::PathBuf;

use tauri::image::Image;
use tauri::{AppHandle, Manager};

pub fn path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|d| d.join("app-icon.png"))
}

/// Never a custom one: see the module docs.
pub fn custom_path(_app: &AppHandle) -> Option<PathBuf> {
    None
}

pub fn current(app: &AppHandle) -> Option<Image<'static>> {
    app.default_window_icon().map(|i| i.clone().to_owned())
}

pub fn apply(_app: &AppHandle) {}
