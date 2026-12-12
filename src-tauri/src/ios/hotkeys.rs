//! iPhone stand-in for `hotkeys.rs`. A phone has no global keyboard shortcuts; the settings shape
//! is kept so a synced or restored config reads the same, and volume changes from the lock screen
//! share [`change_volume`] with the desktop.

use std::collections::HashMap;
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::db::Db;
use crate::state::AppState;
use crate::tauri_plugin_global_shortcut::{Shortcut, ShortcutState};

pub const SETTINGS_KEY: &str = "global_hotkeys";

pub(crate) static LAST_NONZERO_VOLUME: AtomicI64 = AtomicI64::new(100);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HotkeyAction {
    PlayPause,
    NextTrack,
    PrevTrack,
    VolumeUp,
    VolumeDown,
    MuteToggle,
    SeekForward,
    SeekBackward,
    ToggleShuffle,
    ToggleRepeat,
    TogglePlaylist,
    ShowApp,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HotkeysConfig {
    pub enabled: bool,
    pub bindings: HashMap<HotkeyAction, String>,
    #[serde(default)]
    pub target_playlist_id: Option<String>,
    #[serde(default)]
    pub target_playlist_name: Option<String>,
    #[serde(default = "default_true")]
    pub notify_playlist_toggle: bool,
}

impl Default for HotkeysConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            bindings: HashMap::new(),
            target_playlist_id: None,
            target_playlist_name: None,
            notify_playlist_toggle: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HotkeyRegisterResult {
    pub success: bool,
    pub config: HotkeysConfig,
    pub errors: HashMap<HotkeyAction, String>,
}

pub struct HotkeysManager {
    pub config: Mutex<HotkeysConfig>,
}

impl HotkeysManager {
    pub fn new(config: HotkeysConfig) -> Self {
        Self { config: Mutex::new(config) }
    }

    /// Keeps the config (so it round-trips through settings) and registers nothing.
    pub fn apply_config(&self, _app: &AppHandle, new_config: HotkeysConfig) -> HotkeyRegisterResult {
        *self.config.lock().unwrap() = new_config.clone();
        HotkeyRegisterResult { success: true, config: new_config, errors: HashMap::new() }
    }

    pub fn handle_event(&self, _app: &AppHandle, _shortcut: &Shortcut, _state: ShortcutState) {}

    pub fn get_config(&self) -> HotkeysConfig {
        self.config.lock().unwrap().clone()
    }
}

/// iOS launches an app with no arguments of this kind.
pub fn action_from_args(_args: &[String]) -> Option<HotkeyAction> {
    None
}

/// Kept for the call sites that route an action here (a second launch never happens on iOS).
pub fn execute_action(app: &AppHandle, action: HotkeyAction) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let Some(state) = app.try_state::<Arc<AppState>>() else { return };
        let state = state.inner().clone();
        match action {
            HotkeyAction::PlayPause => state.resume_or_toggle().await,
            HotkeyAction::NextTrack => state.next_in_queue().await,
            HotkeyAction::PrevTrack => state.prev_in_queue().await,
            _ => {}
        }
    });
}

/// Same as the desktop: read, change, set, persist and echo the volume.
pub(crate) fn change_volume(state: &AppState, app: &AppHandle, f: impl FnOnce(i64) -> i64) {
    static LOCK: Mutex<()> = Mutex::new(());
    let _guard = LOCK.lock().unwrap();
    let volume = f(state.player.volume()).clamp(0, 100);
    if state.player.set_volume(volume).is_ok() {
        if volume > 0 {
            LAST_NONZERO_VOLUME.store(volume, Ordering::Relaxed);
        }
        state.db.set_setting("volume", &volume.to_string());
        let _ = app.emit("volume", volume);
        state.media_set_volume(volume);
    }
}

pub fn load_config(db: &Db) -> HotkeysConfig {
    if let Some(json) = db.get_setting(SETTINGS_KEY) {
        if let Ok(cfg) = serde_json::from_str::<HotkeysConfig>(&json) {
            return cfg;
        }
    }
    HotkeysConfig::default()
}

pub fn save_config(db: &Db, config: &HotkeysConfig) {
    if let Ok(json) = serde_json::to_string(config) {
        db.set_setting(SETTINGS_KEY, &json);
    }
}
