//! iPhone stand-in for `mini.rs`. The mini player is a desktop widget; on iPhone the lock screen
//! and Control Center play that part.

use tauri::{AppHandle, PhysicalPosition, PhysicalSize, WebviewWindow};

pub const LABEL: &str = "mini";

pub fn open(_app: &AppHandle) -> Result<(), String> {
    Err("The mini player isn't available on iPhone".into())
}

pub fn set_compact(_app: &AppHandle, _compact: bool) -> Result<(), String> {
    Ok(())
}

pub fn save_position(_app: &AppHandle) {}

pub fn close(_app: &AppHandle) {}

/// The only window fills the only screen.
pub(crate) fn on_a_display(
    _win: &WebviewWindow,
    _p: PhysicalPosition<i32>,
    _size: PhysicalSize<u32>,
) -> bool {
    true
}

/// The only window always fits the only screen, so there is never anything to shrink.
pub(crate) fn fit_into(
    _outer: PhysicalSize<u32>,
    _display: PhysicalSize<u32>,
    _area_pos: PhysicalPosition<i32>,
    _area: PhysicalSize<u32>,
) -> Option<(PhysicalPosition<i32>, PhysicalSize<u32>)> {
    None
}
