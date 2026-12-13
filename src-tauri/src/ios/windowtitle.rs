//! iPhone stand-in for `windowtitle.rs`: an iOS app has no window title to show.

use innertube::SongItem;
use tauri::AppHandle;

pub fn apply(_app: &AppHandle, _item: Option<&SongItem>) {}
