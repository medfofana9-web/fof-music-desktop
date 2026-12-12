// FOF Music, 2026-12-12. The remote library gets no native bridge or credentials.
// only_ui in lib.rs and the capability list allow only the bundled player and mini.
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

#[cfg(target_os = "ios")]
use crate::ios_window_ext::MobileWindowExt as _;

const LIBRARY: &str = "https://medfofana9-web.github.io/cadence/#/quran";
const LABEL: &str = "fof-library";

fn show(app: &AppHandle) -> Result<(), String> {
    let window = if let Some(window) = app.get_webview_window(LABEL) {
        window
    } else {
        let url = LIBRARY.parse().map_err(|_| "Invalid library address")?;
        WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(url))
            .title("FOF Music • Personal library")
            .inner_size(1120., 800.)
            .min_inner_size(420., 580.)
            .on_navigation(|u| {
                u.scheme() == "https"
                    && u.host_str() == Some("medfofana9-web.github.io")
                    && u.port().is_none()
                    && u.path().starts_with("/cadence/")
            })
            .build()
            .map_err(|e| e.to_string())?
    };
    window.unminimize().map_err(|e| e.to_string())?;
    window.show().map_err(|e| e.to_string())?;
    window.set_focus().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn open_fof_library(app: AppHandle) -> Result<(), String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    let handle = app.clone();
    app.run_on_main_thread(move || {
        let _ = tx.send(show(&handle));
    })
    .map_err(|e| e.to_string())?;
    rx.await.map_err(|_| "The library window did not respond".to_string())?
}

// The queue stores only a stable scoped id. Fetch a fresh grant for each native load,
// including lookahead, so private URLs are never written to playlists or history.
use std::sync::Mutex;
use crate::orchestrator::{PlaybackData, ResolveError};
static SESSION: Mutex<Option<(String,String)>> = Mutex::new(None);
const FILES: &str = "https://cadence-files.medfofana9.workers.dev";
const SUPA: &str = "https://ixfusgtcorctjgzjylaj.supabase.co";
const PUBLIC_KEY: &str = "sb_publishable_5XiaUirw_wLmm6lk67ltyA_wnBRSNdj";

#[tauri::command]
pub fn fof_session(owner: String, token: String) -> Result<(), String> {
    let mut active = SESSION.lock().map_err(|_| "Library unavailable")?;
    *active = if token.is_empty() { None } else { Some((owner, token)) };
    Ok(())
}
fn identity(id: &str) -> Option<(&str,&str)> {
    let (owner, track) = id.strip_prefix("FOF:")?.split_once(':')?;
    let safe = |s: &str| !s.is_empty() && s.len() <= 160 && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
    (safe(owner) && safe(track)).then_some((owner,track))
}
async fn post(url: &str, token: &str, body: serde_json::Value, supa: bool) -> Option<serde_json::Value> {
    let mut req = crate::http::client().post(url).bearer_auth(token)
        .timeout(std::time::Duration::from_secs(12))
        .header("content-type","application/json").body(body.to_string());
    if supa { req = req.header("apikey", PUBLIC_KEY); }
    let bytes = req.send().await.ok()?.error_for_status().ok()?.bytes().await.ok()?;
    serde_json::from_slice(&bytes).ok()
}
async fn grant(owner: &str, track: &str, token: &str) -> Option<String> {
    let path = format!("{owner}/audio/{track}");
    let data = post(&format!("{FILES}/sign"),token,serde_json::json!({"paths":[&path]}),false).await?;
    let url = data["urls"].get(path.as_str())?.as_str()?;
    if !url.starts_with(&format!("{FILES}/f/{path}?")) { return None; }
    Some(url.to_owned())
}
/// A short-lived address for one of the user's own uploads: the files worker first, then the
/// Supabase bucket the older uploads still live in.
async fn signed(owner: &str, track: &str, token: &str) -> Option<String> {
    if let Some(url) = grant(owner,track,token).await { return Some(url); }
    let path = format!("/object/sign/music/{owner}/audio/{track}");
    let data = post(&format!("{SUPA}/storage/v1{path}"),token,serde_json::json!({"expiresIn":43200}),true).await?;
    let signed = data["signedURL"].as_str()?;
    if !signed.starts_with(&format!("{path}?")) { return None; }
    Some(format!("{SUPA}/storage/v1{signed}"))
}
/// The same grant for a download (fof_offline.rs), only for the signed-in owner's own tracks.
pub async fn grant_url(owner: &str, track: &str) -> Option<String> {
    let id = format!("FOF:{owner}:{track}");
    let (o,t) = identity(&id)?;
    let (user,token) = SESSION.lock().ok()?.clone()?;
    if user != o { return None; }
    signed(o,t,&token).await
}
pub async fn resolve(id: &str) -> Result<PlaybackData,ResolveError> {
    let missing = || ResolveError::Fof;
    if id.starts_with(URL_PREFIX) { return resolve_url(id); }
    let (owner,track) = identity(id).ok_or_else(missing)?;
    let (user,token) = SESSION.lock().map_err(|_| missing())?.clone().ok_or_else(missing)?;
    if user != owner { return Err(missing()); }
    // A copy kept on this device plays first: no network, no grant (fof_offline.rs).
    if let Some(path) = crate::fof_offline::local_copy(owner,track) {
        return Ok(PlaybackData { stream_client:"FOF-offline".into(), ..crate::local::playback_data(id,&path.to_string_lossy()).map_err(|_| missing())? });
    }
    let url = signed(owner,track,&token).await.ok_or_else(missing)?;
    if !SESSION.lock().map_err(|_| missing())?.as_ref().is_some_and(|s| s.0 == owner) { return Err(missing()); }
    Ok(PlaybackData {
        video_id:id.into(),stream_url:url,itag:0,headers:Default::default(),
        expires_in_seconds:43000,loudness_db:None,playback_ping:None,title:None,artists:None,
        duration:None,thumbnail:None,is_video:None,is_episode:None,live:false,stream_client:"FOF".into()
    })
}

// --- Audio that is not YouTube and not a personal upload: Quran recitations, lectures, podcast
// enclosures, sleep sounds. The queue row carries the address itself, base64url-encoded so the id
// stays one opaque token: `FOFURL:<base64url(https URL)>`. Only https, only a real host name, no
// credentials, bounded length. These are spoken word, so they never seed a radio (state.rs).
pub const URL_PREFIX: &str = "FOFURL:";
/// A queue whose `source_id` starts with this is spoken word (Quran, hadith, lectures, podcasts,
/// audiobooks) even when its rows are YouTube videos: autoplay never appends music to it.
pub const SPOKEN_SOURCE: &str = "FOFSPOKEN:";
const MAX_URL: usize = 2048;

pub fn is_spoken(video_id: &str) -> bool { video_id.starts_with(URL_PREFIX) }
pub fn is_spoken_source(source_id: &str) -> bool { source_id.starts_with(SPOKEN_SOURCE) }

/// The https address behind a `FOFURL:` id, or `None` when the id is not one we will play.
pub fn url_of(id: &str) -> Option<String> {
    use base64::Engine;
    let enc = id.strip_prefix(URL_PREFIX)?.trim_end_matches('=');
    if enc.is_empty() || enc.len() > MAX_URL.div_ceil(3) * 4 { return None; }
    let bytes = base64::engine::general_purpose::URL_SAFE_NO_PAD.decode(enc).ok()?;
    let url = String::from_utf8(bytes).ok()?;
    if url.len() > MAX_URL || url.chars().any(|c| c.is_whitespace() || c.is_control()) { return None; }
    let parsed = reqwest::Url::parse(&url).ok()?;
    let host = parsed.host_str()?.to_ascii_lowercase();
    if host.starts_with('[') || host.parse::<std::net::IpAddr>().is_ok() { return None; }
    let ok = parsed.scheme() == "https"
        && host.contains('.')
        && host != "localhost" && !host.ends_with(".localhost") && !host.ends_with(".local")
        && parsed.username().is_empty() && parsed.password().is_none();
    ok.then_some(url)
}

fn resolve_url(id: &str) -> Result<PlaybackData,ResolveError> {
    let url = url_of(id).ok_or(ResolveError::Fof)?;
    Ok(PlaybackData {
        video_id:id.into(),stream_url:url,itag:0,headers:Default::default(),
        // A public file: nothing to refresh, but keep it out of any long-lived cache.
        expires_in_seconds:6*3600,loudness_db:None,playback_ping:None,title:None,artists:None,
        duration:None,thumbnail:None,is_video:Some(false),is_episode:Some(true),live:false,stream_client:"FOFURL".into()
    })
}

#[test]
fn public_https_urls_only() {
    use base64::Engine;
    let id = |u: &str| format!("{URL_PREFIX}{}", base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(u));
    let ok = "https://server8.mp3quran.net/afs/067.mp3";
    assert_eq!(url_of(&id(ok)).as_deref(), Some(ok));
    assert_eq!(url_of(&format!("{}==", id(ok))).as_deref(), Some(ok));
    assert!(url_of(&id("https://podcasts.muslimcentral.com/a b.mp3")).is_none());
    for bad in ["http://server8.mp3quran.net/afs/067.mp3", "file:///etc/passwd", "https://127.0.0.1/x.mp3",
        "https://[::1]/x.mp3", "https://localhost/x.mp3", "https://user:pw@example.com/x.mp3", "https://nodot/x.mp3",
        "javascript:alert(1)", ""] {
        assert!(url_of(&id(bad)).is_none(), "{bad}");
    }
    assert!(url_of(&id(&format!("https://example.com/{}", "a".repeat(MAX_URL)))).is_none());
    assert!(url_of("FOFURL:not base64!").is_none());
    assert!(url_of("FOF:me:track").is_none());
    assert!(is_spoken(&id(ok)) && !is_spoken("dQw4w9WgXcQ"));
    assert!(is_spoken_source("FOFSPOKEN:quran") && !is_spoken_source("VLPL123"));
    let data = resolve_url(&id(ok)).unwrap();
    assert_eq!(data.stream_url, ok);
    assert_eq!(data.is_episode, Some(true));
}

#[test]
fn scoped_tracks_only() {
    assert_eq!(identity("FOF:me:track-1"),Some(("me","track-1")));
    for id in ["FOF::id","FOF:me:../secret","FOF:me:id?x","LOCAL:me:id","FOF:me:a:b"] {
        assert!(identity(id).is_none());
    }
}
