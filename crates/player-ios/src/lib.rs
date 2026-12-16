//! The `player` crate's public API on iPhone, backed by one `AVQueuePlayer` that lives in
//! `src-tauri/ios/Sources/FofAudio.swift`. docs/IOS.md has the Rust <-> Swift contract.
//!
//! Rust drives Swift through the `fof_audio_*` C functions Swift exports with `@_cdecl`. Swift
//! answers with [`fof_audio_event`], which this crate exports, and which turns each call into the
//! same [`PlayerEvent`] the libmpv backend sends. `state.rs` reads those events exactly as it does
//! on the Mac, so the semantics below follow `crates/player/src/lib.rs`:
//!
//! - `Playing(bool)` is "not paused and something is loaded", sent only on a change.
//! - `Paused(bool)` is the pause flag alone, sent only on a change.
//! - A gapless advance into the enqueued item is `TrackEnded` with `is_idle() == false`; the end
//!   of the last item is `TrackEnded` with `is_idle() == true`.
//! - Repeat-one sends `Looped` and no `TrackEnded`.
//!
//! There is one `AVQueuePlayer` for the life of the process, so there is one `Player` too: a
//! second `Player::new` (the Recap's preview player) is refused rather than handed a player that
//! would take over the music.

use std::collections::HashMap;
use std::ffi::{c_char, CStr, CString};
use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU64, Ordering};
use std::sync::Mutex;

use tokio::sync::mpsc::{unbounded_channel, UnboundedReceiver, UnboundedSender};

#[derive(Debug, thiserror::Error)]
pub enum Error {
    /// Kept for parity with the libmpv backend's variant name; carries a message here.
    #[error("player: {0}")]
    Mpv(String),
    #[error("Tempo and pitch adjustment aren't available in this build")]
    NoPitchFilter,
    #[error("Reverb isn't available: {0}")]
    Reverb(String),
    #[error("Invalid playback effect values")]
    InvalidParams,
    #[error("{0} isn't available on iPhone")]
    Unsupported(&'static str),
}

/// Same events as the libmpv backend. See `crates/player/src/lib.rs` for what each one means.
#[derive(Debug, Clone)]
pub enum PlayerEvent {
    Position(f64),
    Duration(f64),
    Playing(bool),
    Paused(bool),
    TrackEnded,
    Looped,
    TrackFailed(String),
    AudioDeviceLost,
    LookaheadFailed(String),
    VideoFailed(String),
    /// The libmpv backend's "this stream keeps running dry" report (the app then reloads it from a
    /// fresh link). AVPlayer waits out a slow stream by itself, so this one never sends it.
    Starving(String),
    Error(String),
}

/// Session reverb controls. Same shape and serde names as the libmpv backend, because the UI
/// stores and sends them. Reverb itself is not available on iPhone.
#[derive(Debug, Clone, Copy, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Reverb {
    pub enabled: bool,
    pub preset: u8,
    pub dry: u8,
    pub wet: u8,
    pub decay: f64,
    pub pre_delay: u16,
    pub damping: u16,
    pub reflections: u8,
}

impl Default for Reverb {
    fn default() -> Self {
        Self {
            enabled: false,
            preset: 3,
            dry: 100,
            wet: 25,
            decay: 1.1,
            pre_delay: 0,
            damping: 8000,
            reflections: 100,
        }
    }
}

/// Music video frames are never produced on iPhone; the type exists so the API matches.
pub struct Thumbnail {
    pub pts: f64,
    pub width: usize,
    pub height: usize,
    pub rgba: Vec<u8>,
}

/// Whether `url` is an HLS playlist rather than a file.
pub fn is_hls(url: &str) -> bool {
    url.split(['?', '#']).next().is_some_and(|path| path.ends_with(".m3u8"))
}

/// The libmpv backend decodes with a second mpv instance (karaoke). Not on iPhone.
pub fn decode_to_wav(
    _input: &str,
    _out_wav: &std::path::Path,
    _headers: &HashMap<String, String>,
    _cancel: &AtomicBool,
    _max_secs: Option<f64>,
) -> anyhow::Result<()> {
    anyhow::bail!("decoding to WAV isn't available on iPhone")
}

// ---------------------------------------------------------------------------------------------
// Swift side. On iOS these resolve against FofAudio.swift's `@_cdecl` functions at link time.
// Anywhere else (a `cargo test --workspace` on a desktop) the stand-ins at the bottom answer.

#[cfg(target_os = "ios")]
extern "C" {
    fn fof_app_ready();
    fn fof_audio_load(
        url: *const c_char,
        headers_json: *const c_char,
        start_secs: f64,
        paused: bool,
        gain_db: f64,
    );
    fn fof_audio_enqueue(url: *const c_char, headers_json: *const c_char, gain_db: f64);
    fn fof_audio_clear_next();
    fn fof_audio_play();
    fn fof_audio_pause();
    fn fof_audio_stop();
    fn fof_audio_seek(secs: f64);
    fn fof_audio_set_volume(v01: f64);
    fn fof_audio_set_rate(rate: f64);
    fn fof_audio_set_gain(gain_db: f64);
    fn fof_audio_set_loop(on: bool);
    fn fof_audio_set_crossfade(secs: f64);
    fn fof_audio_finish_current();
    fn fof_audio_set_true_length(secs: f64);
    fn fof_audio_clock() -> f64;
    fn fof_audio_is_idle() -> bool;
    fn fof_audio_is_paused() -> bool;
}

#[cfg(not(target_os = "ios"))]
#[allow(clippy::missing_safety_doc)]
mod desktop_standins {
    use super::c_char;
    pub unsafe fn fof_audio_load(_: *const c_char, _: *const c_char, _: f64, _: bool, _: f64) {}
    pub unsafe fn fof_audio_enqueue(_: *const c_char, _: *const c_char, _: f64) {}
    pub unsafe fn fof_audio_clear_next() {}
    pub unsafe fn fof_audio_play() {}
    pub unsafe fn fof_audio_pause() {}
    pub unsafe fn fof_audio_stop() {}
    pub unsafe fn fof_audio_seek(_: f64) {}
    pub unsafe fn fof_audio_set_volume(_: f64) {}
    pub unsafe fn fof_audio_set_rate(_: f64) {}
    pub unsafe fn fof_audio_set_gain(_: f64) {}
    pub unsafe fn fof_audio_set_loop(_: bool) {}
    pub unsafe fn fof_audio_set_crossfade(_: f64) {}
    pub unsafe fn fof_audio_finish_current() {}
    pub unsafe fn fof_audio_set_true_length(_: f64) {}
    pub unsafe fn fof_audio_clock() -> f64 {
        -1.0
    }
    pub unsafe fn fof_audio_is_idle() -> bool {
        true
    }
    pub unsafe fn fof_audio_is_paused() -> bool {
        false
    }
}
#[cfg(not(target_os = "ios"))]
use desktop_standins::*;

/// A Rust string as a C string. Interior NULs cannot come from a URL or JSON we built, but a
/// panic over one would take the app down, so they are dropped instead.
fn c(s: &str) -> CString {
    CString::new(s.replace('\0', "")).unwrap_or_default()
}

// ---------------------------------------------------------------------------------------------
// Process-wide state shared with the Swift callback.

/// Where events go. Set by the one `Player`.
static TX: Mutex<Option<UnboundedSender<PlayerEvent>>> = Mutex::new(None);
/// One `Player` per process (see the module docs).
static TAKEN: AtomicBool = AtomicBool::new(false);
/// The URL playing and the one enqueued behind it, as they were handed over: the libmpv
/// backend's `path` property, which `state.rs` compares against the URLs it loaded.
static PATHS: Mutex<Paths> = Mutex::new(Paths { current: None, next: None });

struct Paths {
    current: Option<String>,
    next: Option<String>,
}

fn send(ev: PlayerEvent) {
    if let Some(tx) = TX.lock().unwrap().as_ref() {
        let _ = tx.send(ev);
    }
}

/// Swift -> Rust. `kind` numbers are fixed by docs/IOS.md.
///
/// # Safety
/// `text` is NULL or a NUL-terminated string that stays valid for the duration of the call.
#[no_mangle]
pub unsafe extern "C" fn fof_audio_event(kind: i32, value: f64, text: *const c_char) {
    let text = if text.is_null() {
        String::new()
    } else {
        CStr::from_ptr(text).to_string_lossy().into_owned()
    };
    let ev = match kind {
        1 => PlayerEvent::Position(value),
        2 => PlayerEvent::Duration(value),
        3 => PlayerEvent::Playing(value != 0.0),
        4 => PlayerEvent::Paused(value != 0.0),
        5 => {
            // The last item ended and nothing was behind it: AVQueuePlayer is empty now.
            let mut p = PATHS.lock().unwrap();
            p.current = None;
            p.next = None;
            PlayerEvent::TrackEnded
        }
        6 => PlayerEvent::Looped,
        7 => {
            let mut p = PATHS.lock().unwrap();
            // AVQueuePlayer moves on to the enqueued item by itself when one fails, as mpv does.
            p.current = p.next.take();
            PlayerEvent::TrackFailed(if text.is_empty() {
                "Couldn't play this track.".to_owned()
            } else {
                text
            })
        }
        8 => PlayerEvent::AudioDeviceLost,
        9 => {
            PATHS.lock().unwrap().next = None;
            PlayerEvent::LookaheadFailed(text)
        }
        10 => PlayerEvent::Error(text),
        11 => {
            // Gapless advance: the enqueued item is the one playing now. mpv reports this as the
            // previous file's end-file EOF, with the player still busy, and so does this.
            let mut p = PATHS.lock().unwrap();
            p.current = p.next.take();
            PlayerEvent::TrackEnded
        }
        other => {
            tracing::warn!(kind = other, "unknown audio event from Swift");
            return;
        }
    };
    send(ev);
}

// ---------------------------------------------------------------------------------------------

#[derive(Clone, Copy)]
struct Params {
    speed: f64,
    semitones: i32,
    reverb: Reverb,
}

pub struct Player {
    events: Option<UnboundedReceiver<PlayerEvent>>,
    params: Mutex<Params>,
    volume: AtomicI64,
    /// Crossfade length in ms, kept so `set_crossfade` can say whether it turned on or off.
    crossfade_ms: AtomicU64,
    /// The headers and gain of the last `load`, for a lookahead that `enqueue` hands over without
    /// its own (mpv's header properties are global, so the libmpv backend behaves the same way).
    last_headers: Mutex<String>,
    gain_bits: AtomicU64,
}

impl Player {
    pub fn new(_cache_dir: &str) -> Result<Self, Error> {
        if TAKEN.swap(true, Ordering::SeqCst) {
            return Err(Error::Unsupported("A second player"));
        }
        let (tx, rx) = unbounded_channel();
        *TX.lock().unwrap() = Some(tx);
        // Swift: dark full-screen window around the web view, audio session ready (FofChrome.swift).
        unsafe { fof_app_ready() };
        Ok(Player {
            events: Some(rx),
            params: Mutex::new(Params { speed: 1.0, semitones: 0, reverb: Reverb::default() }),
            volume: AtomicI64::new(100),
            crossfade_ms: AtomicU64::new(0),
            last_headers: Mutex::new("{}".to_owned()),
            gain_bits: AtomicU64::new(0f64.to_bits()),
        })
    }

    pub fn take_events(&mut self) -> Option<UnboundedReceiver<PlayerEvent>> {
        self.events.take()
    }

    pub fn load(
        &self,
        url: &str,
        headers: &HashMap<String, String>,
        gain_db: Option<f64>,
        start: Option<f64>,
        live: bool,
    ) -> Result<(), Error> {
        let headers = serde_json::to_string(headers).unwrap_or_else(|_| "{}".to_owned());
        *self.last_headers.lock().unwrap() = headers.clone();
        let gain = gain_db.unwrap_or(0.0);
        self.gain_bits.store(gain.to_bits(), Ordering::Relaxed);
        // A broadcast starts at its live edge, as in the libmpv backend (#424).
        let start = if live { 0.0 } else { start.unwrap_or(0.0).max(0.0) };
        {
            let mut p = PATHS.lock().unwrap();
            p.current = Some(url.to_owned());
            p.next = None;
        }
        let (u, h) = (c(url), c(&headers));
        // The pause flag survives a load, as mpv's does: the caller unpauses with `play`.
        unsafe { fof_audio_load(u.as_ptr(), h.as_ptr(), start, fof_audio_is_paused(), gain) };
        Ok(())
    }

    /// Karaoke's growing WAV. Karaoke needs ONNX Runtime, which this build does not ship.
    pub fn load_wav_stream(
        &self,
        _url: &str,
        _gain_db: Option<f64>,
        _start: Option<f64>,
    ) -> Result<(), Error> {
        Err(Error::Unsupported("Karaoke"))
    }

    /// No overlap on iPhone yet: a manual change is a plain load.
    pub fn load_fading(
        &self,
        url: &str,
        headers: &HashMap<String, String>,
        gain_db: Option<f64>,
        start: Option<f64>,
        live: bool,
    ) -> Result<bool, Error> {
        self.load(url, headers, gain_db, start, live).map(|()| false)
    }

    /// AVQueuePlayer takes files and HLS playlists alike.
    pub fn can_enqueue(&self, _url: &str) -> bool {
        true
    }

    pub fn enqueue(&self, url: &str) -> Result<(), Error> {
        let headers = self.last_headers.lock().unwrap().clone();
        let gain = f64::from_bits(self.gain_bits.load(Ordering::Relaxed));
        PATHS.lock().unwrap().next = Some(url.to_owned());
        let (u, h) = (c(url), c(&headers));
        unsafe { fof_audio_enqueue(u.as_ptr(), h.as_ptr(), gain) };
        Ok(())
    }

    /// Stored and handed to Swift. Returns whether crossfading turned on or off, like the libmpv
    /// backend, but the lookahead lives in the same AVQueuePlayer either way, so nothing has to be
    /// primed again: always false.
    pub fn set_crossfade(&self, secs: Option<f64>) -> bool {
        let ms = secs
            .filter(|s| s.is_finite() && *s >= 1.0)
            .map_or(0, |s| (s.min(10.0) * 1000.0) as u64);
        self.crossfade_ms.store(ms, Ordering::Relaxed);
        unsafe { fof_audio_set_crossfade(ms as f64 / 1000.0) };
        false
    }

    /// Ends the playing song now and moves into the lookahead, as AVPlayer's own end would. For a
    /// song AVPlayer times too long: past its real length there is only silence. Swift answers
    /// with the usual Advanced / TrackEnded, so the queue moves exactly once, with the sound.
    pub fn finish_current(&self) {
        unsafe { fof_audio_finish_current() };
    }

    /// The playing song's real length, when AVPlayer's is longer. Crossfade and the end-of-song
    /// checks in Swift go by it.
    pub fn set_true_length(&self, secs: f64) {
        unsafe { fof_audio_set_true_length(secs) };
    }

    pub fn clear_playlist(&self) -> Result<(), Error> {
        PATHS.lock().unwrap().next = None;
        unsafe { fof_audio_clear_next() };
        Ok(())
    }

    pub fn stop(&self) -> Result<(), Error> {
        {
            let mut p = PATHS.lock().unwrap();
            p.current = None;
            p.next = None;
        }
        unsafe { fof_audio_stop() };
        Ok(())
    }

    pub fn is_idle(&self) -> bool {
        unsafe { fof_audio_is_idle() }
    }

    pub fn is_crossfading(&self) -> bool {
        false
    }

    pub fn is_paused(&self) -> bool {
        unsafe { fof_audio_is_paused() }
    }

    /// The file being heard, as the libmpv backend reports it for a `Starving` report. Never asked
    /// for here, since this backend never sends one.
    pub fn path(&self) -> Option<String> {
        None
    }

    pub fn play(&self) -> Result<(), Error> {
        unsafe { fof_audio_play() };
        Ok(())
    }

    pub fn pause(&self) -> Result<(), Error> {
        unsafe { fof_audio_pause() };
        Ok(())
    }

    pub fn toggle(&self) -> Result<(), Error> {
        if self.is_paused() {
            self.play()
        } else {
            self.pause()
        }
    }

    pub fn set_loop_file(&self, on: bool) -> Result<(), Error> {
        unsafe { fof_audio_set_loop(on) };
        Ok(())
    }

    pub fn seek(&self, position_secs: f64) -> Result<(), Error> {
        if position_secs.is_finite() {
            unsafe { fof_audio_seek(position_secs.max(0.0)) };
        }
        Ok(())
    }

    /// Slider percent, on the same perceptual curve as the libmpv backend: mpv's volume property
    /// is cubed into a gain, AVPlayer's volume is that gain directly.
    pub fn set_volume(&self, volume: i64) -> Result<(), Error> {
        let volume = volume.clamp(0, 100);
        self.volume.store(volume, Ordering::Relaxed);
        unsafe { fof_audio_set_volume(perceptual_gain(volume)) };
        Ok(())
    }

    pub fn volume(&self) -> i64 {
        self.volume.load(Ordering::Relaxed)
    }

    /// The app's proxy setting cannot reach AVPlayer; audio streams direct (or through the
    /// loopback audio proxy, which honours it).
    pub fn set_http_proxy(&self, _proxy: Option<&str>) -> Result<(), Error> {
        Ok(())
    }

    pub fn set_gain(&self, gain_db: Option<f64>) -> Result<(), Error> {
        let gain = gain_db.unwrap_or(0.0);
        self.gain_bits.store(gain.to_bits(), Ordering::Relaxed);
        unsafe { fof_audio_set_gain(gain) };
        Ok(())
    }

    pub fn set_speed(&self, speed: f64) -> Result<(), Error> {
        let p = *self.params.lock().unwrap();
        self.set_playback_params(speed, p.semitones, p.reverb)
    }

    pub fn set_pitch(&self, semitones: i32) -> Result<(), Error> {
        let p = *self.params.lock().unwrap();
        self.set_playback_params(p.speed, semitones, p.reverb)
    }

    /// Speed only: AVPlayer keeps pitch while changing rate (`timePitchAlgorithm`), and has no
    /// separate pitch shift or reverb, so those answer the same errors a libmpv without the filters
    /// does.
    pub fn set_playback_params(
        &self,
        speed: f64,
        semitones: i32,
        reverb: Reverb,
    ) -> Result<(), Error> {
        if !speed.is_finite()
            || !(0.5..=2.0).contains(&speed)
            || !(-12..=12).contains(&semitones)
            || !(1..=6).contains(&reverb.preset)
            || reverb.dry > 100
            || reverb.wet > 100
            || reverb.reflections > 100
            || !reverb.decay.is_finite()
            || !(0.1..=10.0).contains(&reverb.decay)
            || reverb.pre_delay > 200
            || !(500..=20000).contains(&reverb.damping)
        {
            return Err(Error::InvalidParams);
        }
        if semitones != 0 {
            return Err(Error::NoPitchFilter);
        }
        if reverb.enabled && reverb.wet != 0 {
            return Err(Error::Reverb("not on iPhone".to_owned()));
        }
        let mut p = self.params.lock().unwrap();
        unsafe { fof_audio_set_rate(speed) };
        *p = Params { speed, semitones, reverb };
        Ok(())
    }

    pub fn speed(&self) -> f64 {
        self.params.lock().unwrap().speed
    }

    pub fn clock(&self) -> Option<f64> {
        let t = unsafe { fof_audio_clock() };
        (t.is_finite() && t >= 0.0).then_some(t)
    }

    pub fn playback_params(&self) -> (f64, i32, Reverb) {
        let p = self.params.lock().unwrap();
        (p.speed, p.semitones, p.reverb)
    }

    // ---- music video (video.rs on the desktop). The picture is not drawn on iPhone. ----

    pub fn set_video_for(&self, _audio_url: &str, _video_url: &str) {}

    /// The URL playing, exactly as it was handed to `load` or `enqueue`.
    pub fn current_path(&self) -> Option<String> {
        if self.is_idle() {
            return None;
        }
        PATHS.lock().unwrap().current.clone()
    }

    pub fn set_video_visible(&self, _on: bool) {}

    pub fn set_video_window(&self, _wid: i64) -> Result<(), Error> {
        Err(Error::Unsupported("Music video"))
    }

    pub fn video_output_up(&self) -> bool {
        false
    }

    pub fn video_thumbnail(&self, _max_width: usize, _unless_at: Option<f64>) -> Option<Thumbnail> {
        None
    }
}

/// The libmpv backend's slider curve (`perceptual_to_mpv`), then mpv's own cubic volume law, which
/// together give the amplitude the Mac plays at for the same slider position.
fn perceptual_gain(percent: i64) -> f64 {
    if percent <= 0 {
        return 0.0;
    }
    let mpv = 100.0 * 10f64.powf(-(1.0 - percent.min(100) as f64 / 100.0).powf(1.5));
    (mpv / 100.0).powi(3)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn full_volume_is_unity_and_zero_is_silent() {
        assert_eq!(perceptual_gain(100), 1.0);
        assert_eq!(perceptual_gain(0), 0.0);
        assert!(perceptual_gain(50) > 0.0 && perceptual_gain(50) < 1.0);
    }

    #[test]
    fn hls_is_told_by_its_path() {
        assert!(is_hls("https://x/y/index.m3u8?a=b"));
        assert!(!is_hls("https://x/videoplayback?mime=audio%2Fmp4"));
    }
}
