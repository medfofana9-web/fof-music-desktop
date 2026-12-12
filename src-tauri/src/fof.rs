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
pub async fn resolve(id: &str) -> Result<PlaybackData,ResolveError> {
    let missing = || ResolveError::Fof;
    let (owner,track) = identity(id).ok_or_else(missing)?;
    let (user,token) = SESSION.lock().map_err(|_| missing())?.clone().ok_or_else(missing)?;
    if user != owner { return Err(missing()); }
    let url = if let Some(url) = grant(owner,track,&token).await {
        url
    } else {
        let path = format!("/object/sign/music/{owner}/audio/{track}");
        let data = post(&format!("{SUPA}/storage/v1{path}"),&token,serde_json::json!({"expiresIn":43200}),true).await.ok_or_else(missing)?;
        let signed = data["signedURL"].as_str().ok_or_else(missing)?;
        if !signed.starts_with(&format!("{path}?")) { return Err(missing()); }
        format!("{SUPA}/storage/v1{signed}")
    };
    if !SESSION.lock().map_err(|_| missing())?.as_ref().is_some_and(|s| s.0 == owner) { return Err(missing()); }
    Ok(PlaybackData {
        video_id:id.into(),stream_url:url,itag:0,headers:Default::default(),
        expires_in_seconds:43000,loudness_db:None,playback_ping:None,title:None,artists:None,
        duration:None,thumbnail:None,is_video:None,is_episode:None,live:false,stream_client:"FOF".into()
    })
}
#[test]
fn scoped_tracks_only() {
    assert_eq!(identity("FOF:me:track-1"),Some(("me","track-1")));
    for id in ["FOF::id","FOF:me:../secret","FOF:me:id?x","LOCAL:me:id","FOF:me:a:b"] {
        assert!(identity(id).is_none());
    }
}
