//! UI updates without a new app: the iPhone needs no new IPA, and the Mac no build machine.
//!
//! The app serves its screens from a downloaded copy of the UI when there is a newer one that was
//! built for this exact native core (`native-api`), and from the copy inside the IPA otherwise.
//! CI writes that number from the native code itself (scripts/native-api.sh), so a build and the
//! screens published from the same native code always match; the `2` checked in is for local builds.
//! The origin stays `tauri://localhost`, so every command keeps working, and nothing here needs a
//! connection: with no network the app simply keeps the copy it last used.
//!
//! The Mac switches to a waiting copy only at launch: it has more than one window, and they must all
//! come from the same copy.
//!
//! Layout under `Application Support/fof-ui` (`FOF Music UI` on the Mac):
//!   current/  the copy in use (has `fof-ui.json`; `.ok` once the UI has said it loaded)
//!   next/     a verified download waiting to be switched to
//!   tries     present while `current` has been launched but not yet confirmed
//!   bad       version that failed to load, never downloaded again
//!
//! A copy that does not confirm itself (`fof_ui_ok`) by the following launch is thrown away, so a
//! broken UI can cost at most one launch before the IPA's own copy comes back.

use std::borrow::Cow;
use std::path::{Path, PathBuf};
use std::sync::{OnceLock, RwLock};

use serde::Deserialize;
use tauri::utils::assets::{AssetKey, AssetsIter, CspHash};
use tauri::{Assets, Runtime};

#[cfg(not(target_os = "macos"))]
const FEED: &str =
    "https://github.com/medfofana9-web/fof-music-desktop/releases/download/ios-ui-latest";
/// Its own package: it carries the number of the Mac build it goes with, which the Mac's updater
/// compares against (ui/src/lib/updater.svelte.ts).
#[cfg(target_os = "macos")]
const FEED: &str =
    "https://github.com/medfofana9-web/fof-music-desktop/releases/download/mac-ui-latest";

#[cfg(not(target_os = "macos"))]
const FOLDER: &str = "fof-ui";
#[cfg(target_os = "macos")]
const FOLDER: &str = "FOF Music UI";

pub fn native_api() -> u32 {
    include_str!("../native-api").trim().parse().unwrap_or(0)
}

#[derive(Deserialize, Clone, Default)]
struct Manifest {
    version: u64,
    native: u32,
    #[serde(default)]
    sha256: String,
}

static BASE: OnceLock<PathBuf> = OnceLock::new();
static BUNDLED: OnceLock<u64> = OnceLock::new();
static ROOT: RwLock<Option<PathBuf>> = RwLock::new(None);

fn base() -> &'static Path {
    BASE.get_or_init(|| {
        let home = std::env::var_os("HOME").map(PathBuf::from).unwrap_or_else(std::env::temp_dir);
        home.join("Library/Application Support").join(FOLDER)
    })
}

fn read_manifest(dir: &Path) -> Option<Manifest> {
    serde_json::from_slice(&std::fs::read(dir.join("fof-ui.json")).ok()?).ok()
}

fn usable(m: &Manifest) -> bool {
    m.native == native_api() && m.version > *BUNDLED.get().unwrap_or(&0)
}

/// Moves a waiting download into place. Returns whether there was one.
fn promote() -> bool {
    let (b, next) = (base(), base().join("next"));
    match read_manifest(&next) {
        Some(m) if usable(&m) => {
            let cur = b.join("current");
            let _ = std::fs::remove_dir_all(&cur);
            if std::fs::rename(&next, &cur).is_err() {
                return false;
            }
            let _ = std::fs::remove_file(b.join("tries"));
            true
        }
        Some(_) => {
            let _ = std::fs::remove_dir_all(&next);
            false
        }
        None => false,
    }
}

/// Decides, once at launch, which copy of the UI this run uses.
fn choose() -> Option<PathBuf> {
    let b = base();
    promote();
    let cur = b.join("current");
    let m = read_manifest(&cur)?;
    if !usable(&m) {
        let _ = std::fs::remove_dir_all(&cur);
        return None;
    }
    if !cur.join(".ok").exists() {
        if b.join("tries").exists() {
            // Launched once already and never said it loaded: give up on it.
            let _ = std::fs::write(b.join("bad"), m.version.to_string());
            let _ = std::fs::remove_dir_all(&cur);
            let _ = std::fs::remove_file(b.join("tries"));
            return None;
        }
        let _ = std::fs::write(b.join("tries"), b"1");
    }
    Some(cur)
}

/// Stands in for a moment while the embedded assets are moved into [`OtaAssets`].
pub struct Empty;

impl<R: Runtime> Assets<R> for Empty {
    fn get(&self, _: &AssetKey) -> Option<Cow<'_, [u8]>> {
        None
    }
    fn iter(&self) -> Box<AssetsIter<'_>> {
        Box::new(std::iter::empty())
    }
    fn csp_hashes(&self, _: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        Box::new(std::iter::empty())
    }
}

pub struct OtaAssets<R: Runtime> {
    embedded: Box<dyn Assets<R>>,
}

impl<R: Runtime> OtaAssets<R> {
    pub fn new(embedded: Box<dyn Assets<R>>) -> Self {
        let bundled = embedded
            .get(&AssetKey::from("fof-ui.json"))
            .and_then(|b| serde_json::from_slice::<Manifest>(&b).ok())
            .map(|m| m.version)
            .unwrap_or(0);
        let _ = BUNDLED.set(bundled);
        *ROOT.write().unwrap() = choose();
        Self { embedded }
    }
}

impl<R: Runtime> Assets<R> for OtaAssets<R> {
    fn get(&self, key: &AssetKey) -> Option<Cow<'_, [u8]>> {
        let root = ROOT.read().ok()?.clone();
        let Some(root) = root else { return self.embedded.get(key) };
        let rel = key.as_ref().trim_start_matches('/');
        if rel.split('/').any(|p| p == "..") {
            return None;
        }
        std::fs::read(root.join(rel)).ok().map(Cow::Owned)
    }

    fn iter(&self) -> Box<AssetsIter<'_>> {
        self.embedded.iter()
    }

    fn csp_hashes(&self, html_path: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        self.embedded.csp_hashes(html_path)
    }
}

/// The UI calls this a few seconds after it has drawn: the copy in use is good.
#[tauri::command]
pub fn fof_ui_ok() {
    if let Some(root) = ROOT.read().ok().and_then(|r| r.clone()) {
        let _ = std::fs::write(root.join(".ok"), b"1");
        let _ = std::fs::remove_file(base().join("tries"));
    }
}

/// Whether a newer UI is downloaded and waiting.
#[tauri::command]
pub fn fof_ui_pending() -> bool {
    read_manifest(&base().join("next")).is_some_and(|m| usable(&m))
}

/// Switches to the waiting UI now; the page reloads itself afterwards.
#[tauri::command]
pub fn fof_ui_apply() -> bool {
    if !promote() {
        return false;
    }
    let cur = base().join("current");
    let _ = std::fs::write(base().join("tries"), b"1");
    *ROOT.write().unwrap() = Some(cur);
    true
}

fn newest_known() -> u64 {
    let b = base();
    [read_manifest(&b.join("current")), read_manifest(&b.join("next"))]
        .into_iter()
        .flatten()
        .map(|m| m.version)
        .chain(std::iter::once(*BUNDLED.get().unwrap_or(&0)))
        .max()
        .unwrap_or(0)
}

async fn fetch_once() -> Result<bool, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(120))
        .build()
        .map_err(|e| e.to_string())?;
    let m: Manifest = client
        .get(format!("{FEED}/fof-ui.json"))
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    let bad: u64 = std::fs::read_to_string(base().join("bad"))
        .ok()
        .and_then(|s| s.trim().parse().ok())
        .unwrap_or(0);
    if m.native != native_api() || m.version <= newest_known() || m.version == bad {
        return Ok(false);
    }
    let bytes = client
        .get(format!("{FEED}/ui.zip"))
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .bytes()
        .await
        .map_err(|e| e.to_string())?;
    use sha2::Digest;
    let digest: String = sha2::Sha256::digest(&bytes).iter().map(|b| format!("{b:02x}")).collect();
    if !m.sha256.eq_ignore_ascii_case(&digest) {
        return Err("checksum mismatch".into());
    }
    let tmp = base().join("next.tmp");
    let _ = std::fs::remove_dir_all(&tmp);
    std::fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
    zip::ZipArchive::new(std::io::Cursor::new(bytes))
        .map_err(|e| e.to_string())?
        .extract(&tmp)
        .map_err(|e| e.to_string())?;
    match read_manifest(&tmp) {
        Some(got) if got.version == m.version && got.native == m.native && tmp.join("index.html").exists() => {}
        _ => {
            let _ = std::fs::remove_dir_all(&tmp);
            return Err("package incomplete".into());
        }
    }
    let next = base().join("next");
    let _ = std::fs::remove_dir_all(&next);
    std::fs::rename(&tmp, &next).map_err(|e| e.to_string())?;
    Ok(true)
}

/// Looks for a newer UI shortly after launch and then every few hours.
pub fn start_checks() {
    tauri::async_runtime::spawn(async {
        tokio::time::sleep(std::time::Duration::from_secs(15)).await;
        loop {
            if let Err(e) = fetch_once().await {
                tracing::info!("ui update check: {e}");
            }
            tokio::time::sleep(std::time::Duration::from_secs(6 * 3600)).await;
        }
    });
}
