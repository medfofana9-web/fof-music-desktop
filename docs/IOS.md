# FOF Music for iPhone

Decided 2026-12-12. Supersedes the Capacitor shell in `medfofana9-web/cadence/mobile`.

## Decision

One product, one codebase. The iPhone app is this repository built for iOS with Tauri 2:

| Layer | Mac | iPhone |
|---|---|---|
| Screens | `ui/` (SvelteKit, Svelte 5) | same `ui/`, phone layouts chosen at runtime (`platform.isPhone`) |
| Music core | `src-tauri` + `crates/innertube` | same crates, compiled for `aarch64-apple-ios` |
| Queue, radio, autoplay, history, stats, lyrics | `state.rs`, `orchestrator.rs`, `db.rs` | unchanged |
| Audio | `crates/player` on libmpv | `crates/player-ios` (same API, renamed to `player` in `lib.rs`) on AVPlayer (`src-tauri/ios/Sources/FofAudio.swift`) |
| Now Playing / remote commands | `media.rs` (souvlaki) | `media_ios.rs` → MPNowPlayingInfoCenter / MPRemoteCommandCenter |
| Tray, hotkeys, mini player, Discord, karaoke, app icon, autostart, updater | desktop only | iOS stand-in modules with the same API (`src-tauri/src/ios/`) |
| BotGuard PoToken (V8) | on | off: degrades to VISIONOS / TVHTML5_SIMPLY clients, which the orchestrator already falls back to |

Why not keep the Capacitor app: it loads a separate 8,000-line vanilla JS app that shares no screens, models
or player logic with the Mac. Every Mac improvement had to be rewritten by hand. With one codebase, a Mac
change reaches the phone on the next IPA build.

Why not React Native or SwiftUI: both mean rewriting 58,000 lines of Svelte and the 9,000-line queue engine.

## Rules for keeping the Mac build untouched

- Desktop call sites are not edited. iOS swaps whole modules with `#[cfg_attr(target_os = "ios", path = ...)]`.
- iOS-only Cargo dependencies go under `[target.'cfg(target_os = "ios")'.dependencies]`; desktop-only ones move
  under `cfg(not(target_os = "ios"))` without version changes.
- The Mac workflow builds `master`; iOS work lands on `master` only after the Mac workflow passes on the branch.

How that is done:

- `crates/player` is not built for iOS at all. `crates/player-ios` has the same public API, and `lib.rs`
  does `extern crate player_ios as player;` on iOS, so `use player::...` everywhere is unchanged.
- The desktop-only plugins (single-instance, autostart, window-state, global-shortcut) are empty crates on
  iOS. `src-tauri/src/ios/plugins.rs` has no-op modules under the same names, brought into scope in
  `lib.rs` on iOS only, so the builder chain is unchanged. The window-state stand-in also injects
  `window.__FOF_PLATFORM__ = "ios"` into the page.
- The few window calls Tauri compiles for desktop only (`unminimize`, `center`, `set_decorations`,
  `set_fullscreen`, builder `decorations`/`skip_taskbar`/`focused`) come from traits in
  `src-tauri/src/ios/window_ext.rs`, imported with `#[cfg(target_os = "ios")]` lines.
- Capabilities: `default.json` lists the desktop platforms, `ios.json` is the same set without global
  shortcuts. `tauri.ios.conf.json` sets the bundle id and a plain full-screen window.
- Audio formats: AVPlayer cannot demux WebM/Opus, so on iOS `find_format` (and the rustypipe fallback)
  only offer the MP4/AAC streams.

## Player contract (Rust ↔ Swift)

Swift exports C symbols with `@_cdecl`; Rust declares them `extern "C"`. All strings are UTF-8, NUL-terminated,
owned by the caller for the duration of the call.

Rust → Swift (commands):

```
void fof_audio_load(const char *url, const char *headers_json, double start_secs, bool paused, double gain_db);
void fof_audio_enqueue(const char *url, const char *headers_json, double gain_db); // gapless lookahead (AVQueuePlayer)
void fof_audio_clear_next(void);
void fof_audio_play(void);
void fof_audio_pause(void);
void fof_audio_stop(void);
void fof_audio_seek(double secs);
void fof_audio_set_volume(double v01);          // 0..1, applied to the player, not the system volume
void fof_audio_set_rate(double rate);           // speed; pitch kept (timePitchAlgorithm = .timeDomain)
void fof_audio_set_gain(double gain_db);        // loudness gain of the item playing (gapless advance re-applies it)
void fof_audio_set_loop(bool on);
void fof_audio_set_crossfade(double secs);      // 0 = off
void fof_audio_finish_current(void);           // end the playing song now (it ran past its real length); answers Advanced / TrackEnded
void fof_audio_set_true_length(double secs);    // the playing song's real length when AVPlayer's is longer (crossfade and end checks use it)
double fof_audio_clock(void);                   // current position, -1 when idle
bool fof_audio_is_idle(void);
bool fof_audio_is_paused(void);
void fof_nowplaying_set(const char *json);      // {title, artist, album, artworkUrl, duration, position, rate, liked}
void fof_nowplaying_clear(void);
```

Swift → Rust (events), exported by Rust with `#[no_mangle]`:

```
void fof_audio_event(int32_t kind, double value, const char *text);
// kind: 1 Position, 2 Duration, 3 Playing(value!=0), 4 Paused(value!=0), 5 TrackEnded, 6 Looped,
//       7 TrackFailed(text), 8 AudioDeviceLost, 9 LookaheadFailed(text), 10 Error(text),
//       11 Advanced (AVQueuePlayer moved to the enqueued item; Rust treats it as TrackEnded of the previous)
void fof_remote_command(int32_t kind, double value);
// kind: 1 play, 2 pause, 3 toggle, 4 next, 5 previous, 6 seek(value secs), 7 like, 8 skip forward 15, 9 skip back 15
```

Audio session: `.playback`, mode `.default`, policy `.longFormAudio`. Interruptions pause and resume when
`shouldResume` is set. Route change `.oldDeviceUnavailable` (headphones pulled) pauses. Only one AVQueuePlayer
exists for the life of the process, so two tracks can never play at once.

## Provider notes

YouTube Music streaming uses the same unofficial InnerTube clients as the Mac app. It is not an official
integration and can break when Google changes its clients.

## Offline

- FOF personal cloud songs and files imported from the Files app: `fof_offline.rs`, as before.
- YouTube Music ("Keep library downloaded", the rules of LiMusic for Android's `LibraryDownloader`):
  `src-tauri/src/yt_offline.rs` (files, index, queue) and `ui/src/lib/fof/ytOffline.svelte.ts` (library
  pass, hooks). Files are `<app data>/Offline/yt/<videoId>.m4a` + `.jpg`, written via `.part` and only
  renamed into place once every byte arrived and the head sniffs as audio; `index.json` beside them holds
  metadata, collections (Liked songs `LM`, playlists by bare id, albums by their `OLAK…` playlist id),
  the queue and the settings. Streams come from the orchestrator (MP4/AAC on iOS, no itag 139) and are
  fetched as 2 MiB bounded `Range` chunks (googlevideo throttles open-ended reads), two songs at a time,
  3 tries per chunk, then backoff 30 s → 30 min, five attempts before a song shows as failed. A `.part`
  resumes only when the new stream has the same itag and length. Wi-Fi only (default) holds every YouTube
  download until Wi-Fi; a storage cap stops new ones. `AppState::resolve` plays a kept file before any
  network, so these songs play in airplane mode. The Mac never calls these commands.

## Build

`.github/workflows/fof-ios.yml` on a macOS runner: `pnpm build` → `tauri ios init` → copy `src-tauri/ios/Sources`
into the generated project → unsigned `xcodebuild` → `Payload/` zip → `FOFMusic.ipa`, bundle id
`com.fof.music.ios` (the same id as the previous iPhone app, so iLoader replaces it in place).
