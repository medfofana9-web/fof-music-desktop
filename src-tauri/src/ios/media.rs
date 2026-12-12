//! iPhone stand-in for `media.rs`: the lock screen, Control Center, AirPods and CarPlay controls.
//!
//! Same public API as the souvlaki module ([`spawn`], [`MediaHandle`], [`cover_url`]), so
//! `state.rs` drives it unchanged. Out: every change is pushed to Swift as one JSON object through
//! `fof_nowplaying_set` (FofAudio.swift writes `MPNowPlayingInfoCenter`). In: Swift's
//! `MPRemoteCommandCenter` handlers call [`fof_remote_command`], which routes into the same
//! `AppState` methods the desktop's media keys use. docs/IOS.md has the numbers.

use std::ffi::{c_char, CString};
use std::sync::{Arc, Mutex, OnceLock};

use innertube::Rating;
use tauri::{AppHandle, Manager};

use crate::state::AppState;

extern "C" {
    fn fof_nowplaying_set(json: *const c_char);
    fn fof_nowplaying_clear();
    fn fof_open_url(url: *const c_char);
}

/// Open a web link in Safari (lastfm.rs `open_browser`, the iOS branch).
pub(crate) fn open_url(url: &str) -> std::io::Result<()> {
    let url = CString::new(url).map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidInput, e))?;
    unsafe { fof_open_url(url.as_ptr()) };
    Ok(())
}

/// The app, for remote commands arriving on Swift's thread.
static APP: OnceLock<AppHandle> = OnceLock::new();

#[derive(Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct NowPlaying {
    title: String,
    artist: String,
    album: Option<String>,
    artwork_url: Option<String>,
    /// Listening seconds, like the desktop's MPRIS: track seconds divided by the speed.
    duration: Option<f64>,
    position: f64,
    /// 1 while playing, 0 while paused. Elapsed time is already in listening seconds.
    rate: f64,
    #[serde(skip)]
    has_track: bool,
}

pub struct MediaHandle {
    np: Mutex<NowPlaying>,
}

impl MediaHandle {
    fn push(&self, np: &NowPlaying) {
        if !np.has_track {
            unsafe { fof_nowplaying_clear() };
            return;
        }
        let Ok(json) = serde_json::to_string(np) else { return };
        let Ok(json) = CString::new(json) else { return };
        unsafe { fof_nowplaying_set(json.as_ptr()) };
    }

    pub fn set_metadata(
        &self,
        title: &str,
        artist: &str,
        album: Option<&str>,
        cover: Option<&str>,
    ) {
        let mut np = self.np.lock().unwrap();
        np.title = title.to_owned();
        np.artist = artist.to_owned();
        np.album = album.map(str::to_owned);
        np.artwork_url = cover.map(str::to_owned);
        // A new track: its length is not known until AVPlayer has it open.
        np.duration = None;
        np.position = 0.0;
        np.has_track = true;
        self.push(&np);
    }

    pub fn set_album(&self, album: &str) {
        let mut np = self.np.lock().unwrap();
        np.album = Some(album.to_owned());
        self.push(&np);
    }

    pub fn set_duration(&self, secs: f64, speed: f64) {
        let mut np = self.np.lock().unwrap();
        np.duration = Some(secs / speed);
        self.push(&np);
    }

    pub fn set_playback(&self, playing: bool, pos: f64, speed: f64) {
        let mut np = self.np.lock().unwrap();
        np.position = (pos / speed).max(0.0);
        np.rate = if playing { 1.0 } else { 0.0 };
        self.push(&np);
    }

    /// iOS has no per-app volume in Now Playing.
    pub fn set_volume(&self, _volume: i64) {}
}

pub fn spawn(app: AppHandle) -> Option<MediaHandle> {
    let _ = APP.set(app);
    Some(MediaHandle { np: Mutex::new(NowPlaying::default()) })
}

/// Same as the desktop's: a cover big enough for the lock screen.
pub(crate) fn cover_url(url: &str) -> String {
    static WH: OnceLock<regex::Regex> = OnceLock::new();
    static S: OnceLock<regex::Regex> = OnceLock::new();
    let wh = WH.get_or_init(|| regex::Regex::new(r"=w\d+-h\d+").expect("static regex"));
    let s = S.get_or_init(|| regex::Regex::new(r"=s\d+").expect("static regex"));
    if wh.is_match(url) {
        wh.replace(url, "=w512-h512").into_owned()
    } else if s.is_match(url) {
        s.replace(url, "=s512").into_owned()
    } else {
        url.to_owned()
    }
}

/// Swift -> Rust: a lock screen / Control Center / headphone press. Numbers from docs/IOS.md.
#[no_mangle]
pub extern "C" fn fof_remote_command(kind: i32, value: f64) {
    let Some(app) = APP.get().cloned() else { return };
    tauri::async_runtime::spawn(async move {
        let Some(state) = app.try_state::<Arc<AppState>>() else { return };
        let state = state.inner().clone();
        match kind {
            1 => {
                if !state.player.is_idle() && !state.player.is_paused() {
                    return;
                }
                state.resume_or_toggle().await
            }
            2 => {
                let _ = state.player.pause();
            }
            3 => state.resume_or_toggle().await,
            4 => state.next_in_queue().await,
            5 => state.prev_in_queue().await,
            6 if value.is_finite() => {
                // Listening seconds from the scrubber, track seconds for the player.
                let _ = state.user_seek((value * state.player.speed()).max(0.0)).await;
            }
            7 => like_current(&state).await,
            8 | 9 => {
                let delta = if kind == 8 { 15.0 } else { -15.0 } * state.player.speed();
                let _ = state.user_seek((state.current_position() + delta).max(0.0)).await;
            }
            _ => {}
        }
    });
}

/// The lock screen's like button: like the song playing, as the player bar's thumb does.
async fn like_current(state: &Arc<AppState>) {
    let snapshot = state.playback_snapshot().await;
    let Some(video_id) = snapshot.pointer("/now/videoId").and_then(|v| v.as_str()) else {
        return;
    };
    if let Err(e) = crate::commands::write_rating(state, video_id, Rating::Like).await {
        tracing::warn!(error = %e, "like from the lock screen failed");
    }
}
