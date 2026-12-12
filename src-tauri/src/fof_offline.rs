// FOF Music, 2026-12-12. Copies of the user's own cloud songs kept on this device, songs imported
// from the Files app, and read-only access to what the previous iPhone app left behind.
//
// Three places, three rules:
// - `<app data>/Offline/<owner>/<track>.<ext>`: downloads this app made. The only files here that
//   "Remove download" may delete.
// - `<Application Support>/OfflineMusic/song-<track>.<ext>` + `playlist.json`: the previous iPhone
//   app's downloads (same bundle id, so the same container). Indexed where they are; never moved,
//   renamed or deleted.
// - `<Documents>/sleep/<night>/`: the previous app's sleep recordings. Listed read-only.
//
// YouTube streams are never downloaded: only `FOF:<owner>:<track>` ids reach this module.
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use tauri::{AppHandle, Emitter, Manager};

static DIRS: OnceLock<Dirs> = OnceLock::new();
/// Track id → file name in the legacy folder, read once per launch (and again after a refresh).
static LEGACY: Mutex<Option<HashMap<String, String>>> = Mutex::new(None);
/// One download at a time per track.
static ACTIVE: Mutex<Option<HashSet<String>>> = Mutex::new(None);

struct Dirs {
    offline: PathBuf,
    imported: PathBuf,
    legacy: Option<PathBuf>,
    sleep: Option<PathBuf>,
}

const AUDIO_EXT: [&str; 9] = ["m4a", "mp3", "aac", "flac", "wav", "ogg", "opus", "aiff", "m4b"];

/// Called once from setup.
pub fn init(app: &AppHandle) {
    let p = app.path();
    let data = p.app_data_dir().unwrap_or_else(|_| std::env::temp_dir());
    // The previous app lived in this same container: Library/Application Support and Documents
    // under the container's home. Only looked for on the phone; on a Mac these would be the user's
    // own folders, which this app has no business reading.
    #[cfg(target_os = "ios")]
    let (legacy, sleep) = {
        let home = p.home_dir().ok();
        let support = [
            home.as_ref().map(|h| h.join("Library/Application Support/OfflineMusic")),
            p.data_dir().ok().map(|d| d.join("OfflineMusic")),
        ];
        (
            support.into_iter().flatten().find(|d| d.is_dir()),
            // Tauri's document_dir follows XDG rules on iOS, which need not be the container's
            // Documents folder, so the container path itself is tried first.
            [home.as_ref().map(|h| h.join("Documents/sleep")), p.document_dir().ok().map(|d| d.join("sleep"))]
                .into_iter()
                .flatten()
                .find(|d| d.is_dir()),
        )
    };
    #[cfg(not(target_os = "ios"))]
    let (legacy, sleep): (Option<PathBuf>, Option<PathBuf>) = (None, None);
    let _ = DIRS.set(Dirs {
        offline: data.join("Offline"),
        imported: data.join("Imported"),
        legacy,
        sleep,
    });
}

fn dirs() -> Option<&'static Dirs> {
    DIRS.get()
}

fn safe(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 160
        && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// `song-<track>.<ext>` → `<track>`: how the previous app named a cloud song's offline copy
/// (app.js: `'song-' + t.id + '.' + songExt(t)`, where `t.id` is the cloud row id).
pub fn legacy_track(name: &str) -> Option<&str> {
    let rest = name.strip_prefix("song-")?;
    let (track, ext) = rest.rsplit_once('.')?;
    (safe(track) && AUDIO_EXT.contains(&ext.to_ascii_lowercase().as_str())).then_some(track)
}

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyRow {
    pub track: String,
    pub name: String,
    pub title: String,
    pub artist: String,
}

/// The previous app's `playlist.json` (FofPlayer.swift `offlineIndex`): an array of rows with
/// `name` plus `title`/`artist`. Rows whose file is not in the folder are skipped, as the old app
/// did. Files in the folder that the index forgot still count: the name alone identifies the track.
pub fn parse_legacy(json: &str, present: &HashSet<String>) -> Vec<LegacyRow> {
    let rows: Vec<serde_json::Value> = serde_json::from_str(json).unwrap_or_default();
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    for r in rows {
        let Some(name) = r["name"].as_str() else { continue };
        let Some(track) = legacy_track(name) else { continue };
        if !present.contains(name) || !seen.insert(track.to_owned()) {
            continue;
        }
        out.push(LegacyRow {
            track: track.into(),
            name: name.into(),
            title: r["title"].as_str().unwrap_or("").into(),
            artist: r["artist"].as_str().unwrap_or("").into(),
        });
    }
    let mut rest: Vec<&String> = present.iter().filter(|n| legacy_track(n).is_some()).collect();
    rest.sort();
    for name in rest {
        let track = legacy_track(name).unwrap_or_default();
        if seen.insert(track.to_owned()) {
            out.push(LegacyRow {
                track: track.into(),
                name: name.clone(),
                title: String::new(),
                artist: String::new(),
            });
        }
    }
    out
}

fn file_len(p: &Path) -> u64 {
    std::fs::metadata(p).ok().filter(|m| m.is_file()).map(|m| m.len()).unwrap_or(0)
}

fn legacy_rows() -> Vec<LegacyRow> {
    let Some(dir) = dirs().and_then(|d| d.legacy.as_ref()) else { return Vec::new() };
    let present: HashSet<String> = std::fs::read_dir(dir)
        .map(|it| {
            it.flatten()
                .filter(|e| file_len(&e.path()) > 0)
                .filter_map(|e| e.file_name().into_string().ok())
                .collect()
        })
        .unwrap_or_default();
    let json = std::fs::read_to_string(dir.join("playlist.json")).unwrap_or_default();
    let rows = parse_legacy(&json, &present);
    if let Ok(mut m) = LEGACY.lock() {
        *m = Some(rows.iter().map(|r| (r.track.clone(), r.name.clone())).collect());
    }
    rows
}

/// A finished download of this app's for `track`, any extension, never a `.part`.
fn own_copy(dir: &Path, owner: &str, track: &str) -> Option<PathBuf> {
    let folder = dir.join(owner);
    AUDIO_EXT.iter().map(|e| folder.join(format!("{track}.{e}"))).find(|p| file_len(p) > 0)
}

/// The file `resolve` should play instead of the network, when there is a valid one.
pub fn local_copy(owner: &str, track: &str) -> Option<PathBuf> {
    if !safe(owner) || !safe(track) {
        return None;
    }
    let d = dirs()?;
    if let Some(p) = own_copy(&d.offline, owner, track) {
        return Some(p);
    }
    let legacy = d.legacy.as_ref()?;
    let name = {
        let mut m = LEGACY.lock().ok()?;
        if m.is_none() {
            drop(m);
            legacy_rows();
            m = LEGACY.lock().ok()?;
        }
        m.as_ref()?.get(track)?.clone()
    };
    let p = legacy.join(name);
    (file_len(&p) > 0).then_some(p)
}

/// What a download's first bytes say it is. AVPlayer needs the right extension on a local file;
/// the upload path (`audio/<track>`) has none. `None` = not audio (an error page, JSON).
pub fn sniff_ext(head: &[u8]) -> Option<&'static str> {
    if head.len() < 12 {
        return None;
    }
    if &head[4..8] == b"ftyp" {
        return Some("m4a");
    }
    if head.starts_with(b"ID3")
        || (head[0] == 0xFF && head[1] & 0xE0 == 0xE0 && head[1] & 0x06 != 0)
    {
        return Some("mp3");
    }
    if head[0] == 0xFF && head[1] & 0xF6 == 0xF0 {
        return Some("aac");
    }
    if head.starts_with(b"fLaC") {
        return Some("flac");
    }
    if head.starts_with(b"RIFF") && &head[8..12] == b"WAVE" {
        return Some("wav");
    }
    if head.starts_with(b"OggS") {
        return Some("ogg");
    }
    if head.starts_with(b"FORM") && (&head[8..12] == b"AIFF" || &head[8..12] == b"AIFC") {
        return Some("aiff");
    }
    None
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OfflineItem {
    /// The cloud track id (the part after `FOF:<owner>:`).
    pub track: String,
    /// Whose library it belongs to; empty for the previous app's copies, which never recorded it.
    pub owner: String,
    pub bytes: u64,
    /// Kept by the previous iPhone app: plays from here, is never deleted by this one.
    pub legacy: bool,
    pub title: String,
    pub artist: String,
}

#[derive(Debug, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OfflineState {
    pub items: Vec<OfflineItem>,
    pub bytes: u64,
    pub legacy_bytes: u64,
}

fn list_state() -> OfflineState {
    let mut st = OfflineState::default();
    let Some(d) = dirs() else { return st };
    if let Ok(owners) = std::fs::read_dir(&d.offline) {
        for o in owners.flatten() {
            let Ok(owner) = o.file_name().into_string() else { continue };
            if !safe(&owner) {
                continue;
            }
            for f in std::fs::read_dir(o.path()).into_iter().flatten().flatten() {
                let Ok(name) = f.file_name().into_string() else { continue };
                let Some((track, ext)) = name.rsplit_once('.') else { continue };
                let bytes = file_len(&f.path());
                if !safe(track) || !AUDIO_EXT.contains(&ext) || bytes == 0 {
                    continue;
                }
                st.bytes += bytes;
                st.items.push(OfflineItem {
                    track: track.into(),
                    owner: owner.clone(),
                    bytes,
                    legacy: false,
                    title: String::new(),
                    artist: String::new(),
                });
            }
        }
    }
    if let Some(legacy) = &d.legacy {
        for r in legacy_rows() {
            let bytes = file_len(&legacy.join(&r.name));
            st.legacy_bytes += bytes;
            st.items.push(OfflineItem {
                track: r.track,
                owner: String::new(),
                bytes,
                legacy: true,
                title: r.title,
                artist: r.artist,
            });
        }
    }
    st
}

#[tauri::command]
pub async fn fof_offline_list() -> Result<OfflineState, String> {
    tauri::async_runtime::spawn_blocking(list_state).await.map_err(|e| e.to_string())
}

/// Download one of the signed-in user's own songs. Progress arrives as `fof-offline-progress`
/// events `{ track, done, total }`. Resolves once the file is complete and renamed into place.
#[tauri::command]
pub async fn fof_offline_download(
    app: AppHandle,
    owner: String,
    track: String,
) -> Result<OfflineItem, String> {
    use futures_util::StreamExt;
    use tokio::io::AsyncWriteExt;
    if !safe(&owner) || !safe(&track) {
        return Err("Not a song in your library".into());
    }
    let d = dirs().ok_or("Storage unavailable")?;
    if let Some(p) = own_copy(&d.offline, &owner, &track) {
        return Ok(OfflineItem {
            bytes: file_len(&p),
            track,
            owner,
            legacy: false,
            title: String::new(),
            artist: String::new(),
        });
    }
    {
        let mut a = ACTIVE.lock().map_err(|_| "Busy")?;
        if !a.get_or_insert_with(HashSet::new).insert(track.clone()) {
            return Err("Already downloading".into());
        }
    }
    struct Release(String);
    impl Drop for Release {
        fn drop(&mut self) {
            if let Ok(mut a) = ACTIVE.lock() {
                if let Some(s) = a.as_mut() {
                    s.remove(&self.0);
                }
            }
        }
    }
    let _release = Release(track.clone());
    let url = crate::fof::grant_url(&owner, &track).await.ok_or("Sign in again to download")?;
    let folder = d.offline.join(&owner);
    tokio::fs::create_dir_all(&folder).await.map_err(|e| e.to_string())?;
    let part = folder.join(format!("{track}.part"));
    let res = crate::http::client()
        .get(&url)
        .timeout(std::time::Duration::from_secs(60 * 20))
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|_| "Download failed. Check your connection.")?;
    let ctype =
        res.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("").to_owned();
    if ctype.starts_with("text/") || ctype.contains("json") {
        return Err("The server did not send audio".into());
    }
    let total = res.content_length().unwrap_or(0);
    let mut file = tokio::fs::File::create(&part).await.map_err(|e| e.to_string())?;
    let mut stream = res.bytes_stream();
    let (mut done, mut head, mut last) = (0u64, Vec::<u8>::new(), std::time::Instant::now());
    let fail = |e: String| {
        let _ = std::fs::remove_file(&part);
        e
    };
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|_| fail("Download interrupted. Try again.".into()))?;
        if head.len() < 16 {
            head.extend_from_slice(&chunk[..chunk.len().min(16 - head.len())]);
        }
        file.write_all(&chunk).await.map_err(|e| fail(e.to_string()))?;
        done += chunk.len() as u64;
        if last.elapsed().as_millis() > 250 {
            last = std::time::Instant::now();
            let _ = app.emit(
                "fof-offline-progress",
                serde_json::json!({ "track": track, "done": done, "total": total }),
            );
        }
    }
    file.flush().await.map_err(|e| fail(e.to_string()))?;
    drop(file);
    if total > 0 && done != total {
        return Err(fail("Download incomplete. Try again.".into()));
    }
    let ext = sniff_ext(&head)
        .ok_or_else(|| fail("That file is not audio this player can keep".into()))?;
    let dest = folder.join(format!("{track}.{ext}"));
    tokio::fs::rename(&part, &dest).await.map_err(|e| fail(e.to_string()))?;
    let _ = app.emit(
        "fof-offline-progress",
        serde_json::json!({ "track": track, "done": done, "total": done }),
    );
    Ok(OfflineItem {
        track,
        owner,
        bytes: done,
        legacy: false,
        title: String::new(),
        artist: String::new(),
    })
}

/// "Remove download": deletes only this app's own copy. The previous app's files are refused.
#[tauri::command]
pub async fn fof_offline_remove(owner: String, track: String) -> Result<(), String> {
    if !safe(&owner) || !safe(&track) {
        return Err("Not a download".into());
    }
    let d = dirs().ok_or("Storage unavailable")?;
    let p = own_copy(&d.offline, &owner, &track)
        .ok_or("Only downloads made by this app can be removed here")?;
    // Belt and braces: the path must still be inside our own folder.
    if !p.starts_with(&d.offline) {
        return Err("Refused".into());
    }
    std::fs::remove_file(p).map_err(|e| e.to_string())
}

// --- Files app import ---------------------------------------------------------------------------

/// A picked file's path: the dialog can hand back `file://` URLs on iOS.
pub fn picked_path(s: &str) -> PathBuf {
    match s.strip_prefix("file://") {
        Some(rest) => PathBuf::from(
            urlencoding::decode(rest).map(|c| c.into_owned()).unwrap_or_else(|_| rest.to_owned()),
        ),
        None => PathBuf::from(s),
    }
}

/// `name.ext`, or `name 2.ext`, `name 3.ext`… whichever is free in `dir`.
pub fn free_name(dir: &Path, file: &str) -> PathBuf {
    let (stem, ext) = file.rsplit_once('.').unwrap_or((file, ""));
    let dot = if ext.is_empty() { "" } else { "." };
    let mut p = dir.join(file);
    let mut n = 2;
    while p.exists() {
        p = dir.join(format!("{stem} {n}{dot}{ext}"));
        n += 1;
    }
    p
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Imported {
    /// The app's own folder for imports, to add to the local library's folders.
    pub dir: String,
    pub files: Vec<String>,
    pub skipped: usize,
}

/// Copy picked audio files into the app's own storage, so they stay playable after the picker's
/// temporary copies are gone. The originals are only read.
#[tauri::command]
pub async fn fof_import_files(paths: Vec<String>) -> Result<Imported, String> {
    let d = dirs().ok_or("Storage unavailable")?;
    let dir = d.imported.clone();
    tauri::async_runtime::spawn_blocking(move || {
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let (mut files, mut skipped) = (Vec::new(), 0);
        for s in paths.iter().take(500) {
            let src = picked_path(s);
            let name = src.file_name().and_then(|n| n.to_str()).unwrap_or("").to_owned();
            let ext =
                name.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase()).unwrap_or_default();
            if name.is_empty() || !AUDIO_EXT.contains(&ext.as_str()) || file_len(&src) == 0 {
                skipped += 1;
                continue;
            }
            let dest = free_name(&dir, &name);
            match std::fs::copy(&src, &dest) {
                Ok(_) => files.push(dest.to_string_lossy().into_owned()),
                Err(_) => skipped += 1,
            }
        }
        Ok(Imported { dir: dir.to_string_lossy().into_owned(), files, skipped })
    })
    .await
    .map_err(|e| e.to_string())?
}

// --- sleep recordings (read-only) ---------------------------------------------------------------

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Night {
    pub id: String,
    /// The previous app's `night.json` as written (start, end, sound, title, clips…).
    pub info: serde_json::Value,
    /// Full paths of the recorded clips, oldest first. Playable as `LOCAL:<path>`.
    pub clips: Vec<String>,
}

#[tauri::command]
pub async fn fof_sleep_nights() -> Result<Vec<Night>, String> {
    let Some(dir) = dirs().and_then(|d| d.sleep.clone()) else { return Ok(Vec::new()) };
    tauri::async_runtime::spawn_blocking(move || {
        let mut out = Vec::new();
        for e in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
            let Ok(id) = e.file_name().into_string() else { continue };
            let info = std::fs::read_to_string(e.path().join("night.json"))
                .ok()
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or(serde_json::Value::Null);
            let mut clips: Vec<String> = std::fs::read_dir(e.path())
                .into_iter()
                .flatten()
                .flatten()
                .map(|f| f.path())
                .filter(|p| p.extension().is_some_and(|x| x == "m4a") && file_len(p) > 0)
                .map(|p| p.to_string_lossy().into_owned())
                .collect();
            clips.sort_by_key(|c| {
                c.rsplit("clip-")
                    .next()
                    .and_then(|n| n.trim_end_matches(".m4a").parse::<u32>().ok())
                    .unwrap_or(0)
            });
            if info.is_null() && clips.is_empty() {
                continue;
            }
            out.push(Night { id, info, clips });
        }
        out.sort_by(|a, b| {
            b.info["start"]
                .as_f64()
                .unwrap_or(0.)
                .total_cmp(&a.info["start"].as_f64().unwrap_or(0.))
        });
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())?
}

// --- podcast feeds ------------------------------------------------------------------------------

/// A podcast's RSS feed as text. Feeds rarely allow a webview to read them (no CORS), which is why
/// the previous iPhone app read them natively too. https only, 8 MB at most.
#[tauri::command]
pub async fn fof_fetch_feed(url: String) -> Result<String, String> {
    use futures_util::StreamExt;
    let ok = reqwest::Url::parse(&url)
        .ok()
        .filter(|u| u.scheme() == "https" && u.username().is_empty() && u.password().is_none());
    let Some(u) = ok else { return Err("Not a feed address".into()) };
    let res = crate::http::client()
        .get(u)
        .timeout(std::time::Duration::from_secs(20))
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|_| "Could not load the feed")?;
    let mut body = Vec::new();
    let mut s = res.bytes_stream();
    while let Some(c) = s.next().await {
        body.extend_from_slice(&c.map_err(|_| "Could not load the feed")?);
        if body.len() > 8 << 20 {
            return Err("Feed too large".into());
        }
    }
    Ok(String::from_utf8_lossy(&body).into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_names_map_to_cloud_ids() {
        assert_eq!(legacy_track("song-abc_123-x.m4a"), Some("abc_123-x"));
        assert_eq!(legacy_track("song-abc.MP3"), Some("abc"));
        for bad in [
            "song-.m4a",
            "song-a/b.m4a",
            "song-abc",
            "song-abc.txt",
            "track-abc.m4a",
            "song-../x.m4a",
            "playlist.json",
        ] {
            assert_eq!(legacy_track(bad), None, "{bad}");
        }
    }

    #[test]
    fn legacy_index_is_read_in_place() {
        let present: HashSet<String> = ["song-a.m4a", "song-b.m4a", "song-c.mp3", "playlist.json"]
            .into_iter()
            .map(String::from)
            .collect();
        let json = r#"[{"title":"A","artist":"X","name":"song-a.m4a"},{"title":"Gone","artist":"Y","name":"song-z.m4a"},
            {"title":"B","artist":"Z","name":"song-b.m4a"},{"name":"../../etc"},{"title":"A again","name":"song-a.m4a"}]"#;
        let rows = parse_legacy(json, &present);
        let tracks: Vec<&str> = rows.iter().map(|r| r.track.as_str()).collect();
        assert_eq!(tracks, ["a", "b", "c"]);
        assert_eq!(rows[0].title, "A");
        assert_eq!(rows[2].title, "");
        assert_eq!(parse_legacy("not json", &present).len(), 3);
    }

    #[test]
    fn sniffs_audio_and_refuses_pages() {
        let mut m4a = vec![0, 0, 0, 0x20];
        m4a.extend_from_slice(b"ftypM4A \0\0\0\0");
        assert_eq!(sniff_ext(&m4a), Some("m4a"));
        assert_eq!(sniff_ext(b"ID3\x04\0\0\0\0\0\0\0\0\0"), Some("mp3"));
        assert_eq!(sniff_ext(&[0xFF, 0xFB, 0x90, 0x64, 0, 0, 0, 0, 0, 0, 0, 0]), Some("mp3"));
        assert_eq!(sniff_ext(b"fLaC\0\0\0\x22\0\0\0\0"), Some("flac"));
        assert_eq!(sniff_ext(b"RIFF\0\0\0\0WAVEfmt "), Some("wav"));
        assert_eq!(sniff_ext(b"<!DOCTYPE html><html>"), None);
        assert_eq!(sniff_ext(b"{\"error\":\"denied\"}"), None);
        assert_eq!(sniff_ext(b"ID3"), None);
    }

    #[test]
    fn own_copies_only() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        std::fs::create_dir_all(dir.join("me")).unwrap();
        std::fs::write(dir.join("me/t1.part"), b"half").unwrap();
        assert_eq!(own_copy(dir, "me", "t1"), None);
        std::fs::write(dir.join("me/t1.m4a"), b"").unwrap();
        assert_eq!(own_copy(dir, "me", "t1"), None, "empty files are not valid copies");
        std::fs::write(dir.join("me/t1.m4a"), b"data").unwrap();
        assert_eq!(own_copy(dir, "me", "t1"), Some(dir.join("me/t1.m4a")));
        assert_eq!(own_copy(dir, "you", "t1"), None);
    }

    #[test]
    fn imports_never_overwrite() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        assert_eq!(free_name(dir, "a.mp3"), dir.join("a.mp3"));
        std::fs::write(dir.join("a.mp3"), b"x").unwrap();
        assert_eq!(free_name(dir, "a.mp3"), dir.join("a 2.mp3"));
        std::fs::write(dir.join("a 2.mp3"), b"x").unwrap();
        assert_eq!(free_name(dir, "a.mp3"), dir.join("a 3.mp3"));
        assert_eq!(
            picked_path("file:///private/var/a%20b.m4a"),
            PathBuf::from("/private/var/a b.m4a")
        );
        assert_eq!(picked_path("/tmp/x.mp3"), PathBuf::from("/tmp/x.mp3"));
    }
}
