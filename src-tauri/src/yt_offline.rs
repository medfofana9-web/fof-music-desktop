// FOF Music, 2026-12-12. "Keep library downloaded" for YouTube Music on the iPhone, ported from
// LiMusic for Android (LibraryDownloader.kt + DownloadUtils.kt): the rules are theirs, the storage is
// the one fof_offline.rs already keeps.
//
// - Files: `<app data>/Offline/yt/<videoId>.m4a` (+ `<videoId>.jpg` artwork). A finished file only
//   ever appears by renaming a `.part` whose bytes were all received and whose first bytes sniff as
//   audio, so "the file exists" means "verified copy": `local_copy` needs nothing else, which is
//   what lets `AppState::resolve` play it in airplane mode right after a restart.
// - Index: `<app data>/Offline/yt/index.json`. Every song's metadata and state, the downloaded
//   collections (Liked songs, playlists, albums) with their track lists, and the settings. It is
//   also the queue: what is still `queued` resumes on the next launch, `.part` and all.
// - A song is kept while anything holds it: it was downloaded by hand, or a kept collection lists
//   it. Removing a collection deletes the songs nothing else holds (Android's `releaseDownloads`).
// - Wi-Fi only (default on) holds every YouTube download until Wi-Fi; a storage cap stops new ones.
// - googlevideo throttles unranged reads to ~2x realtime, so the file is fetched as bounded
//   `Range: bytes=a-b` chunks, the same shape audioproxy.rs streams with.
//
// The commands exist on every platform (the Mac never calls them), so desktop behaviour is unchanged:
// `local_copy` finds no folder there and `resolve` carries on to the network as before.
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

mod plan;
pub use plan::*;

/// Two songs at a time, as LiMusic for Android's download manager runs.
pub const CONCURRENCY: usize = 2;
/// After this many failed attempts a song stops retrying on its own and shows under "couldn't
/// download" with a Retry button.
pub const MAX_ATTEMPTS: u32 = 5;

static DIR: OnceLock<PathBuf> = OnceLock::new();
static INDEX: Mutex<Option<Index>> = Mutex::new(None);
static SAVE_LOCK: Mutex<()> = Mutex::new(());
static BAD_COPIES: Mutex<Option<HashSet<String>>> = Mutex::new(None);
static ACTIVE: Mutex<Option<HashSet<String>>> = Mutex::new(None);
static WAKE: OnceLock<tokio::sync::Notify> = OnceLock::new();
static WAITING: Mutex<&'static str> = Mutex::new("");
static STARTED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

fn wake() -> &'static tokio::sync::Notify {
    WAKE.get_or_init(tokio::sync::Notify::new)
}

// --- storage --------------------------------------------------------------------------------------

pub fn init(app: &AppHandle) {
    let data = app.path().app_data_dir().unwrap_or_else(|_| std::env::temp_dir());
    let d = data.join("Offline").join("yt");
    // The saved artwork shows through the asset protocol; only this folder, not its parents.
    let _ = app.asset_protocol_scope().allow_directory(&d, false);
    let _ = DIR.set(d);
}

fn dir() -> Option<&'static Path> {
    DIR.get().map(PathBuf::as_path)
}

fn file_len(p: &Path) -> u64 {
    std::fs::metadata(p).ok().filter(|m| m.is_file()).map(|m| m.len()).unwrap_or(0)
}

const EXTS: [&str; 3] = ["m4a", "mp3", "aac"];

/// The verified file for `video_id`, when there is one. Cheap: at most three `stat`s, no index.
pub fn local_copy(video_id: &str) -> Option<PathBuf> {
    if BAD_COPIES.lock().ok().is_some_and(|m| m.as_ref().is_some_and(|ids| ids.contains(video_id))) { return None; }
    if !is_video_id(video_id) {
        return None;
    }
    let d = dir()?;
    EXTS.iter().map(|e| d.join(format!("{video_id}.{e}"))).find(|p| file_len(p) > 0)
}

/// Bypass a rejected local file for this session without deleting or replacing it.
pub fn reject_local_copy(video_id: &str, app: &AppHandle) {
    if let Ok(mut bad) = BAD_COPIES.lock() { bad.get_or_insert_with(HashSet::new).insert(video_id.to_owned()); }
    with(|ix| {
        if let Some(t) = ix.tracks.get_mut(video_id) {
            t.status = Status::Failed;
            t.error = "Local copy could not play; retry download".into();
        }
    });
    save();
    changed(app);
}

/// The song's length in seconds as YouTube stated it when it was downloaded ("341", or "5:41" when the library queued it), for a play from
/// the file: the file itself carries no trustworthy length (AVPlayer can time it at twice the song).
pub fn stored_seconds(video_id: &str) -> Option<String> {
    with(|ix| ix.tracks.get(video_id).map(|t| t.meta.duration.trim().to_owned()))
        .filter(|s| crate::songlength::parse(s).is_some())
}

fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn load() -> Index {
    let Some(d) = dir() else { return Index::default() };
    let mut ix: Index = ["index.json", "index.pre-recovery.json"].iter()
        .find_map(|name| std::fs::read_to_string(d.join(name)).ok().and_then(|s| serde_json::from_str(&s).ok()))
        .unwrap_or_default();
    // The files are the truth: a song whose file went missing is queued again, a file the index
    // never recorded as done (the app quit between rename and save) is done.
    for (id, t) in ix.tracks.iter_mut() {
        match local_copy(id) {
            Some(p) => {
                t.status = Status::Done;
                t.bytes = file_len(&p);
                t.ext = p.extension().and_then(|e| e.to_str()).unwrap_or("m4a").into();
                t.art = d.join(format!("{id}.jpg")).is_file();
            }
            None if t.status == Status::Done => {
                t.status = Status::Queued;
                t.bytes = 0;
            }
            None => {}
        }
    }
    ix
}

fn with<R>(f: impl FnOnce(&mut Index) -> R) -> R {
    let mut g = INDEX.lock().unwrap_or_else(|e| e.into_inner());
    let ix = g.get_or_insert_with(load);
    f(ix)
}

fn save() {
    let Some(d) = dir() else { return };
    // Every writer shares the same temp file. Serialize the complete save, not just the snapshot.
    let _guard = SAVE_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let Ok(json) = with(|ix| serde_json::to_vec(ix)) else { return };
    if std::fs::create_dir_all(d).is_err() { return; }
    let current = d.join("index.json");
    let backup = d.join("index.pre-recovery.json");
    // Keep the first valid pre-repair index; a later partial sync cannot overwrite it.
    if !backup.exists() {
        if let Ok(previous) = std::fs::read(&current) {
            if serde_json::from_slice::<Index>(&previous).is_ok() {
                if std::fs::write(&backup, previous).is_err() { return; }
            }
        }
    }
    let tmp = d.join("index.json.tmp");
    if std::fs::write(&tmp, json).is_ok() {
        let _ = std::fs::rename(tmp, current);
    }
}

fn delete_files(ids: &[String]) {
    let Some(d) = dir() else { return };
    for id in ids.iter().filter(|i| is_video_id(i)) {
        for e in ["m4a", "mp3", "aac", "jpg", "part"] {
            let p = d.join(format!("{id}.{e}"));
            if p.starts_with(d) {
                let _ = std::fs::remove_file(p);
            }
        }
    }
}

fn active() -> HashSet<String> {
    ACTIVE.lock().ok().and_then(|a| a.clone()).unwrap_or_default()
}

// --- the worker -----------------------------------------------------------------------------------

fn changed(app: &AppHandle) {
    let _ = app.emit("yt-offline-changed", ());
}

/// Start the queue once per launch: whatever an earlier run left queued resumes here.
pub fn start(app: &AppHandle) {
    if STARTED.swap(true, std::sync::atomic::Ordering::SeqCst) || dir().is_none() {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            pump(&app).await;
            // Woken by a command, or every 30 s to look at the network and the backoff clock.
            let _ = tokio::time::timeout(Duration::from_secs(30), wake().notified()).await;
        }
    });
}

fn set_waiting(app: &AppHandle, why: &'static str) {
    let mut w = WAITING.lock().unwrap_or_else(|e| e.into_inner());
    if *w != why {
        *w = why;
        drop(w);
        changed(app);
    }
}

async fn pump(app: &AppHandle) {
    let running = active();
    if running.len() >= CONCURRENCY {
        return;
    }
    let (prefs, bytes, pending) = with(|ix| {
        (ix.prefs.clone(), ix.bytes(), ix.tracks.values().any(|t| t.status == Status::Queued))
    });
    if !pending {
        set_waiting(app, "");
        return;
    }
    let kind = tauri::async_runtime::spawn_blocking(crate::fof_native::network_kind_code).await.unwrap_or(0);
    // 0 = unknown: on the phone that counts as "not Wi-Fi" (no surprise data use); off the phone
    // there is no monitor at all, so it means "go".
    let on_phone = cfg!(target_os = "ios");
    if kind == 3 {
        return set_waiting(app, "offline");
    }
    if prefs.wifi_only && kind != 1 && (on_phone || kind == 2) {
        return set_waiting(app, "wifi");
    }
    if prefs.cap_bytes > 0 && bytes >= prefs.cap_bytes {
        return set_waiting(app, "storage");
    }
    set_waiting(app, "");
    let jobs = with(|ix| ix.next_jobs(&running, CONCURRENCY - running.len(), now()));
    for id in jobs {
        if let Ok(mut a) = ACTIVE.lock() {
            a.get_or_insert_with(HashSet::new).insert(id.clone());
        }
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            let res = fetch(&app, &id).await;
            with(|ix| {
                let Some(t) = ix.tracks.get_mut(&id) else { return };
                match res {
                    Ok(done) => {
                        t.status = Status::Done;
                        t.bytes = done.bytes;
                        t.ext = done.ext.into();
                        t.art = done.art;
                        t.error.clear();
                        t.attempts = 0;
                        merge_meta(&mut t.meta, &done.meta);
                    }
                    Err(Fail::Gone) => {} // removed while it downloaded
                    Err(Fail::Hard(e)) => {
                        t.status = Status::Failed;
                        t.error = e;
                    }
                    Err(Fail::Soft(e)) => {
                        t.attempts += 1;
                        if t.attempts >= MAX_ATTEMPTS {
                            t.status = Status::Failed;
                            t.error = e;
                        } else {
                            t.retry_at = now() + backoff_secs(t.attempts);
                        }
                    }
                }
            });
            if let Ok(mut a) = ACTIVE.lock() {
                if let Some(s) = a.as_mut() {
                    s.remove(&id);
                }
            }
            save();
            changed(&app);
            wake().notify_one();
        });
    }
}

enum Fail {
    /// Worth trying again later: the network, an expired URL, a stall.
    Soft(String),
    /// Will not get better by itself: not playable, not audio.
    Hard(String),
    /// Nobody wants it any more.
    Gone,
}

struct Done {
    bytes: u64,
    ext: &'static str,
    art: bool,
    meta: TrackMeta,
}

async fn fetch(app: &AppHandle, id: &str) -> Result<Done, Fail> {
    use tokio::io::{AsyncSeekExt, AsyncWriteExt};
    let d = dir().ok_or_else(|| Fail::Hard("Storage unavailable".into()))?;
    tokio::fs::create_dir_all(d).await.map_err(|e| Fail::Hard(e.to_string()))?;
    let state = app
        .try_state::<std::sync::Arc<crate::state::AppState>>()
        .ok_or_else(|| Fail::Soft("Starting up".into()))?
        .inner()
        .clone();
    let data = state
        .orchestrator
        .resolve(id, false, innertube::AudioQuality::High, &state.disabled_clients())
        .await
        .map_err(|e| {
            let msg = e.to_string();
            if is_unplayable(&msg) { Fail::Hard("Not available to download".into()) } else { Fail::Soft("Couldn't reach YouTube Music".into()) }
        })?;
    if data.live || player::is_hls(&data.stream_url) {
        return Err(Fail::Hard("Live streams can't be downloaded".into()));
    }
    let meta = TrackMeta {
        video_id: id.into(),
        title: data.title.clone().unwrap_or_default(),
        artists: data.artists.clone().unwrap_or_default(),
        album: String::new(),
        duration: data.duration.clone().unwrap_or_default(),
        thumbnail: data.thumbnail.clone().unwrap_or_default(),
    };
    let get = |a: u64, b: u64| {
        let mut r = crate::http::client()
            .get(&data.stream_url)
            .header("Range", format!("bytes={a}-{b}"))
            .header("Accept-Encoding", "identity")
            .timeout(Duration::from_secs(90));
        for (k, v) in &data.headers {
            r = r.header(k.as_str(), v.as_str());
        }
        r
    };
    let soft = |_: reqwest::Error| Fail::Soft("Download interrupted".into());
    // The total length off a one-byte range.
    let probe = get(0, 0).send().await.map_err(soft)?;
    if probe.status() == reqwest::StatusCode::FORBIDDEN || probe.status() == reqwest::StatusCode::GONE {
        return Err(Fail::Soft("The stream expired".into()));
    }
    if probe.status() != reqwest::StatusCode::PARTIAL_CONTENT {
        return Err(Fail::Soft(format!("YouTube answered {}", probe.status().as_u16())));
    }
    let total = probe
        .headers()
        .get("content-range")
        .and_then(|v| v.to_str().ok())
        .and_then(total_from_content_range)
        .ok_or_else(|| Fail::Soft("No length".into()))?;
    drop(probe);
    let part = d.join(format!("{id}.part"));
    let (p_itag, p_total) = with(|ix| ix.tracks.get(id).map(|t| (t.part_itag, t.part_total)).unwrap_or((0, 0)));
    let from = resume_from(file_len(&part), p_itag, p_total, data.itag, total);
    with(|ix| {
        if let Some(t) = ix.tracks.get_mut(id) {
            t.part_itag = data.itag;
            t.part_total = total;
        }
    });
    let mut file = tokio::fs::OpenOptions::new()
        .create(true)
        .write(true)
        .truncate(from == 0)
        .open(&part)
        .await
        .map_err(|e| Fail::Hard(e.to_string()))?;
    file.set_len(from).await.map_err(|e| Fail::Hard(e.to_string()))?;
    file.seek(std::io::SeekFrom::Start(from)).await.map_err(|e| Fail::Hard(e.to_string()))?;
    let mut done = from;
    let mut last = std::time::Instant::now();
    for (a, b) in plan_chunks(from, total, CHUNK) {
        if !with(|ix| ix.tracks.contains_key(id)) {
            drop(file);
            let _ = tokio::fs::remove_file(&part).await;
            return Err(Fail::Gone);
        }
        // One chunk, three tries, 1 s / 2 s / 4 s apart. A chunk that still fails leaves the
        // `.part` as far as it got and the song in the queue: the next attempt resumes here.
        let mut tries = 0;
        let bytes = loop {
            tries += 1;
            let r = async {
                let res = get(a, b).send().await.ok()?;
                (res.status() == reqwest::StatusCode::PARTIAL_CONTENT).then_some(())?;
                res.bytes().await.ok()
            }
            .await;
            match r {
                Some(body) if body.len() as u64 == b - a + 1 => break body,
                _ if tries < 3 => tokio::time::sleep(Duration::from_secs(1 << (tries - 1))).await,
                _ => {
                    let _ = file.flush().await;
                    return Err(Fail::Soft("Download interrupted".into()));
                }
            }
        };
        file.write_all(&bytes).await.map_err(|e| Fail::Hard(e.to_string()))?;
        done += bytes.len() as u64;
        if last.elapsed().as_millis() > 300 {
            last = std::time::Instant::now();
            let _ = app.emit("yt-offline-progress", serde_json::json!({ "videoId": id, "done": done, "total": total }));
        }
    }
    file.flush().await.map_err(|e| Fail::Hard(e.to_string()))?;
    drop(file);
    if file_len(&part) != total {
        let _ = tokio::fs::remove_file(&part).await;
        return Err(Fail::Soft("Download incomplete".into()));
    }
    let mut head = [0u8; 16];
    {
        use std::io::Read;
        let _ = std::fs::File::open(&part).and_then(|mut f| f.read_exact(&mut head));
    }
    let ext = match crate::fof_offline::sniff_ext(&head) {
        Some(e @ ("m4a" | "mp3" | "aac")) => e,
        _ => {
            let _ = tokio::fs::remove_file(&part).await;
            return Err(Fail::Hard("Not audio this iPhone can play".into()));
        }
    };
    if !with(|ix| ix.tracks.contains_key(id)) {
        let _ = tokio::fs::remove_file(&part).await;
        return Err(Fail::Gone);
    }
    let target = d.join(format!("{id}.{ext}"));
    // Retain the prior bytes before replacing a rejected download.
    if file_len(&target) > 0 {
        let backup = d.join(format!("{id}.{ext}.recovery-{}", now()));
        tokio::fs::copy(&target, &backup).await.map_err(|e| Fail::Hard(e.to_string()))?;
    }
    tokio::fs::rename(&part, &target).await.map_err(|e| Fail::Hard(e.to_string()))?;
    if let Ok(mut bad) = BAD_COPIES.lock() { if let Some(ids) = bad.as_mut() { ids.remove(id); } }
    let _ = app.emit("yt-offline-progress", serde_json::json!({ "videoId": id, "done": total, "total": total }));
    // Artwork, best effort: the index's thumbnail (the list it came from) or the player's.
    let thumb = with(|ix| ix.tracks.get(id).map(|t| t.meta.thumbnail.clone())).filter(|s| !s.is_empty()).unwrap_or_else(|| meta.thumbnail.clone());
    let art = save_art(d, id, &thumb).await;
    Ok(Done { bytes: total, ext, art, meta })
}

fn is_unplayable(msg: &str) -> bool {
    let m = msg.to_ascii_lowercase();
    ["unavailable", "age", "private", "removed", "not available", "copyright", "sign in"].iter().any(|k| m.contains(k))
}

async fn save_art(d: &Path, id: &str, thumb: &str) -> bool {
    if !thumb.starts_with("https://") {
        return false;
    }
    let Ok(res) = crate::http::client().get(art_url(thumb)).timeout(Duration::from_secs(20)).send().await else { return false };
    if !res.status().is_success() {
        return false;
    }
    let Ok(body) = res.bytes().await else { return false };
    let ok = body.len() > 100 && (body.starts_with(&[0xFF, 0xD8]) || body.starts_with(b"\x89PNG") || body.starts_with(b"RIFF"));
    ok && tokio::fs::write(d.join(format!("{id}.jpg")), &body).await.is_ok()
}

// --- commands --------------------------------------------------------------------------------------

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Row {
    #[serde(flatten)]
    pub meta: TrackMeta,
    pub status: Status,
    pub bytes: u64,
    /// The saved artwork's path, to show through the asset protocol; empty when none was kept.
    pub art: String,
    pub error: String,
    pub manual: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionRow {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub subtitle: String,
    pub thumbnail: String,
    pub auto: bool,
    pub done: usize,
    pub total: usize,
    pub failed: usize,
    /// The collection's songs in order, so its page can be rebuilt from downloads offline.
    pub tracks: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtState {
    pub prefs: Prefs,
    pub tracks: Vec<Row>,
    pub collections: Vec<CollectionRow>,
    pub bytes: u64,
    pub active: Vec<String>,
    /// "", "wifi", "offline" or "storage": why the queue is not moving.
    pub waiting: String,
}

fn snapshot() -> YtState {
    let d = dir();
    let act = active();
    let waiting = WAITING.lock().map(|w| w.to_string()).unwrap_or_default();
    with(|ix| {
        let mut tracks: Vec<Row> = ix
            .tracks
            .values()
            .map(|t| Row {
                meta: t.meta.clone(),
                status: t.status,
                bytes: t.bytes,
                art: match (t.art, d) {
                    (true, Some(d)) => d.join(format!("{}.jpg", t.meta.video_id)).to_string_lossy().into_owned(),
                    _ => String::new(),
                },
                error: t.error.clone(),
                manual: t.manual,
            })
            .collect();
        let added: HashMap<String, i64> = ix.tracks.iter().map(|(k, t)| (k.clone(), t.added)).collect();
        tracks.sort_by_key(|r| std::cmp::Reverse(added.get(&r.meta.video_id).copied().unwrap_or(0)));
        let mut collections: Vec<CollectionRow> = ix
            .collections
            .values()
            .map(|c| {
                let (done, total) = ix.progress(&c.id);
                CollectionRow {
                    id: c.id.clone(),
                    kind: c.kind.clone(),
                    title: c.title.clone(),
                    subtitle: c.subtitle.clone(),
                    thumbnail: c.thumbnail.clone(),
                    auto: c.auto,
                    done,
                    total,
                    failed: c.tracks.iter().filter(|v| ix.tracks.get(*v).is_some_and(|t| t.status == Status::Failed)).count(),
                    tracks: c.tracks.clone(),
                }
            })
            .collect();
        // Liked songs first, then the newest.
        let order: HashMap<String, i64> = ix.collections.iter().map(|(k, c)| (k.clone(), c.added)).collect();
        collections.sort_by_key(|c| (c.kind != "liked", std::cmp::Reverse(order.get(&c.id).copied().unwrap_or(0))));
        YtState { prefs: ix.prefs.clone(), bytes: ix.bytes(), tracks, collections, active: act.into_iter().collect(), waiting }
    })
}

fn after_change(app: &AppHandle) {
    save();
    start(app);
    wake().notify_one();
    changed(app);
}

#[tauri::command]
pub async fn yt_offline_state(app: AppHandle) -> Result<YtState, String> {
    start(&app);
    tauri::async_runtime::spawn_blocking(snapshot).await.map_err(|e| e.to_string())
}

/// A song's own Download (one or several songs, picked by hand).
#[tauri::command]
pub async fn yt_offline_download(app: AppHandle, tracks: Vec<TrackMeta>) -> Result<usize, String> {
    let n = with(|ix| ix.want(&tracks, true, now()));
    after_change(&app);
    Ok(n)
}

/// Keep a playlist, an album or Liked songs downloaded: stores its list and queues what is missing.
#[tauri::command]
pub async fn yt_offline_keep(
    app: AppHandle,
    collection: Collection,
    tracks: Vec<TrackMeta>,
) -> Result<usize, String> {
    if collection.id.is_empty() || collection.id.len() > 200 {
        return Err("Not a playlist".into());
    }
    let n = with(|ix| ix.keep_collection(collection, &tracks, now()));
    after_change(&app);
    Ok(n)
}

/// Songs added to a list (a like, an add-to-playlist): downloaded too when that list is kept.
/// Returns false when the list is not kept.
#[tauri::command]
pub async fn yt_offline_added(app: AppHandle, id: String, tracks: Vec<TrackMeta>) -> Result<bool, String> {
    let kept = with(|ix| {
        if id == "LM" && !ix.collections.contains_key(&id) {
            let collection = Collection { id: id.clone(), kind: "liked".into(), title: "Liked songs".into(), auto: true, ..Default::default() };
            ix.keep_collection(collection, &tracks, now());
            true
        } else { ix.add_to_collection(&id, &tracks, now()).is_some() }
    });
    if kept {
        after_change(&app);
    }
    Ok(kept)
}

/// Stop keeping a collection: its songs that nothing else holds are deleted.
#[tauri::command]
pub async fn yt_offline_drop(app: AppHandle, id: String) -> Result<(), String> {
    let gone = with(|ix| ix.drop_collection(&id));
    delete_files(&gone);
    after_change(&app);
    Ok(())
}

/// After a complete library pass: the automatic collections that are not in the library anymore.
#[tauri::command]
pub async fn yt_offline_prune(app: AppHandle, keep: Vec<String>) -> Result<usize, String> {
    let gone = with(|ix| {
        let stale: Vec<String> = ix.collections.values().filter(|c| c.auto && !keep.contains(&c.id)).map(|c| c.id.clone()).collect();
        stale.iter().flat_map(|id| ix.drop_collection(id)).collect::<Vec<_>>()
    });
    let n = gone.len();
    delete_files(&gone);
    after_change(&app);
    Ok(n)
}

/// "Remove download" on songs.
#[tauri::command]
pub async fn yt_offline_remove(app: AppHandle, ids: Vec<String>) -> Result<(), String> {
    let gone = with(|ix| ix.remove(&ids));
    delete_files(&gone);
    after_change(&app);
    Ok(())
}

/// Retry the failed songs (all of them when `ids` is empty).
#[tauri::command]
pub async fn yt_offline_retry(app: AppHandle, ids: Vec<String>) -> Result<usize, String> {
    let n = with(|ix| ix.retry(&ids));
    after_change(&app);
    Ok(n)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrefsPatch {
    pub keep_library: Option<bool>,
    pub wifi_only: Option<bool>,
    pub cap_bytes: Option<u64>,
}

#[tauri::command]
pub async fn yt_offline_set_prefs(app: AppHandle, prefs: PrefsPatch) -> Result<Prefs, String> {
    let p = with(|ix| {
        if let Some(v) = prefs.keep_library {
            ix.prefs.keep_library = v;
        }
        if let Some(v) = prefs.wifi_only {
            ix.prefs.wifi_only = v;
        }
        if let Some(v) = prefs.cap_bytes {
            ix.prefs.cap_bytes = v;
        }
        ix.prefs.clone()
    });
    after_change(&app);
    Ok(p)
}

