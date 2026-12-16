//! Problem reports, native half. A crash cannot report itself, so it leaves a note that the next
//! launch hands to the screens (`take_crash_reports`), which send it with every other problem
//! report (ui/src/lib/report.ts). The hourly check (.github/workflows/health.yml) turns the reports
//! into GitHub issues for the nightly fix.
//!
//! Three sources, each read once and then removed:
//! - a Rust panic, written by the hook installed in [`init`];
//! - on the Mac, the crash report macOS itself writes to `~/Library/Logs/DiagnosticReports`;
//! - on the iPhone, the crash and hang reports iOS hands the app through MetricKit
//!   (src-tauri/ios/Sources/FofCrash.swift), written to the same folder as the panic notes.
//!
//! Notes carry what broke and where in the code, never songs, accounts or links.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use serde::Serialize;
use serde_json::Value;

static DIR: OnceLock<PathBuf> = OnceLock::new();

/// Notes kept waiting at most; a crash loop must not fill the disk.
const KEEP: usize = 12;
const MAX_DETAIL: usize = 1400;

#[derive(Serialize, Debug, PartialEq)]
pub struct CrashNote {
    pub kind: String,
    pub message: String,
    pub detail: String,
}

fn now_ms() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

/// Install the panic hook (after the existing one, which logs) and, on iOS, start MetricKit.
pub fn init(data_dir: &Path) {
    let dir = data_dir.join("crash-pending");
    let _ = std::fs::create_dir_all(&dir);
    if DIR.set(dir.clone()).is_err() {
        return;
    }
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        if let Some(dir) = DIR.get() {
            let msg = info
                .payload()
                .downcast_ref::<&str>()
                .map(|s| (*s).to_string())
                .or_else(|| info.payload().downcast_ref::<String>().cloned())
                .unwrap_or_else(|| "panic".into());
            let at = info.location().map(|l| format!("{}:{}", l.file(), l.line())).unwrap_or_default();
            let thread = std::thread::current().name().unwrap_or("unnamed").to_string();
            let text = format!("{}\n{at} (thread {thread})", first_line(&msg));
            if count_notes(dir) < KEEP {
                let _ = std::fs::write(dir.join(format!("panic-{}.txt", now_ms())), text);
            }
        }
        previous(info);
    }));
    #[cfg(target_os = "ios")]
    {
        unsafe extern "C" {
            fn fof_crash_watch(dir: *const std::ffi::c_char);
        }
        if let Ok(c) = std::ffi::CString::new(dir.to_string_lossy().as_bytes()) {
            // SAFETY: linked by the iOS Xcode target (FofCrash.swift); the string is copied there.
            unsafe { fof_crash_watch(c.as_ptr()) };
        }
    }
}

fn count_notes(dir: &Path) -> usize {
    std::fs::read_dir(dir).map(|r| r.count()).unwrap_or(0)
}

fn first_line(s: &str) -> String {
    s.lines().next().unwrap_or("").chars().take(300).collect()
}

fn clip(s: String) -> String {
    if s.chars().count() <= MAX_DETAIL {
        s
    } else {
        s.chars().take(MAX_DETAIL).collect()
    }
}

/// Everything waiting since the last launch, oldest first. Each note is read once.
#[tauri::command]
pub fn take_crash_reports() -> Vec<CrashNote> {
    let Some(dir) = DIR.get() else { return Vec::new() };
    let mut out = Vec::new();
    let mut files: Vec<PathBuf> = std::fs::read_dir(dir)
        .map(|r| r.flatten().map(|e| e.path()).collect())
        .unwrap_or_default();
    files.sort();
    for path in files {
        let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
        if name == "mac-seen" {
            continue;
        }
        let text = std::fs::read_to_string(&path).unwrap_or_default();
        let _ = std::fs::remove_file(&path);
        let note = if name.starts_with("panic-") {
            Some(panic_note(&text))
        } else if name.starts_with("metrickit-") {
            serde_json::from_str::<Value>(&text).ok().map(|v| metrickit_note(&v, name.contains("-hang-")))
        } else {
            None
        };
        out.extend(note);
    }
    #[cfg(target_os = "macos")]
    out.extend(mac_reports(dir));
    out
}

fn panic_note(text: &str) -> CrashNote {
    let mut lines = text.lines();
    let msg = lines.next().unwrap_or("panic").to_string();
    CrashNote {
        kind: "crash".into(),
        message: format!("App code stopped (Rust panic): {msg}"),
        detail: clip(lines.collect::<Vec<_>>().join("\n")),
    }
}

/// An MXCrashDiagnostic or MXHangDiagnostic `jsonRepresentation`.
fn metrickit_note(v: &Value, hang: bool) -> CrashNote {
    let meta = &v["diagnosticMetaData"];
    let frames = attributed_frames(&v["callStackTree"]);
    let top = frames.iter().find(|f| !f.starts_with("libsystem") && !f.starts_with("libdispatch")).cloned();
    let message = if hang {
        let dur = meta["hangDuration"].as_str().unwrap_or("").to_string();
        format!("iPhone app froze {dur}").trim().to_string()
    } else {
        let reason = meta["exceptionReason"]["composedMessage"]
            .as_str()
            .or_else(|| meta["terminationReason"].as_str())
            .map(first_line);
        let sig = signal_name(meta["signal"].as_i64());
        let mut m = format!("iPhone app crashed ({sig})");
        if let Some(r) = reason.filter(|r| !r.is_empty()) {
            m.push_str(": ");
            m.push_str(&r);
        }
        m
    };
    let mut detail = String::new();
    for k in ["appBuildVersion", "appVersion", "osVersion", "exceptionType", "exceptionCode", "signal", "terminationReason"] {
        if let Some(x) = meta.get(k).filter(|x| !x.is_null()) {
            detail.push_str(&format!("{k}: {}\n", x.to_string().trim_matches('"')));
        }
    }
    if let Some(t) = top {
        detail.push_str(&format!("first app frame: {t}\n"));
    }
    detail.push_str("stack:\n");
    for f in frames.iter().take(14) {
        detail.push_str("  ");
        detail.push_str(f);
        detail.push('\n');
    }
    CrashNote { kind: if hang { "hang" } else { "crash" }.into(), message, detail: clip(detail) }
}

/// The blamed thread's frames, innermost first, as `binary +offset`.
fn attributed_frames(tree: &Value) -> Vec<String> {
    let stacks = tree["callStacks"].as_array().cloned().unwrap_or_default();
    let stack = stacks
        .iter()
        .find(|s| s["threadAttributed"].as_bool() == Some(true))
        .or_else(|| stacks.first());
    let mut out = Vec::new();
    let mut frame = stack.and_then(|s| s["callStackRootFrames"].as_array()).and_then(|a| a.first()).cloned();
    while let Some(f) = frame {
        if out.len() >= 40 {
            break;
        }
        out.push(format!(
            "{} +{}",
            f["binaryName"].as_str().unwrap_or("?"),
            f["offsetIntoBinaryTextSegment"].as_u64().unwrap_or(0)
        ));
        frame = f["subFrames"].as_array().and_then(|a| a.first()).cloned();
    }
    out
}

fn signal_name(n: Option<i64>) -> String {
    match n {
        Some(4) => "SIGILL".into(),
        Some(5) => "SIGTRAP".into(),
        Some(6) => "SIGABRT".into(),
        Some(9) => "SIGKILL".into(),
        Some(10) => "SIGBUS".into(),
        Some(11) => "SIGSEGV".into(),
        Some(n) => format!("signal {n}"),
        None => "no signal".into(),
    }
}

/// macOS writes `<process>-<date>.ips` for each crash: a one-line JSON header, then a JSON body.
#[cfg(target_os = "macos")]
fn mac_reports(dir: &Path) -> Vec<CrashNote> {
    let Some(home) = std::env::var_os("HOME") else { return Vec::new() };
    let logs = PathBuf::from(home).join("Library/Logs/DiagnosticReports");
    let marker = dir.join("mac-seen");
    let since = std::fs::metadata(&marker)
        .and_then(|m| m.modified())
        .unwrap_or_else(|_| std::time::SystemTime::now() - std::time::Duration::from_secs(3 * 86400));
    let mut out = Vec::new();
    if let Ok(rd) = std::fs::read_dir(&logs) {
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            let ours = name.starts_with("FOF Music") || name.starts_with("fof-music-desktop");
            let newer = e.metadata().and_then(|m| m.modified()).is_ok_and(|t| t > since);
            if ours && newer && name.ends_with(".ips") && out.len() < KEEP {
                if let Ok(text) = std::fs::read_to_string(e.path()) {
                    out.extend(ips_note(&text));
                }
            }
        }
    }
    let _ = std::fs::write(&marker, b"");
    out
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn ips_note(text: &str) -> Option<CrashNote> {
    let (head, body) = text.split_once('\n')?;
    let head: Value = serde_json::from_str(head).ok()?;
    let body: Value = serde_json::from_str(body).ok()?;
    let ex = &body["exception"];
    let kind = ex["type"].as_str().unwrap_or("crash");
    let sig = ex["signal"].as_str().unwrap_or("");
    let images = body["usedImages"].as_array().cloned().unwrap_or_default();
    let ft = body["faultingThread"].as_u64().unwrap_or(0) as usize;
    let frames: Vec<String> = body["threads"][ft]["frames"]
        .as_array()
        .map(|fs| {
            fs.iter()
                .take(14)
                .map(|f| {
                    let img = f["imageIndex"].as_u64().and_then(|i| images.get(i as usize));
                    let bin = img.and_then(|i| i["name"].as_str()).unwrap_or("?");
                    match f["symbol"].as_str() {
                        Some(s) => format!("{bin} {s}"),
                        None => format!("{bin} +{}", f["imageOffset"].as_u64().unwrap_or(0)),
                    }
                })
                .collect()
        })
        .unwrap_or_default();
    let top = frames.iter().find(|f| !f.starts_with("libsystem") && !f.starts_with("libdyld")).cloned();
    let mut message = format!("Mac app crashed ({kind} {sig})").replace(" )", ")");
    if let Some(t) = &top {
        message.push_str(" in ");
        message.push_str(&t.chars().take(120).collect::<String>());
    }
    let mut detail = format!(
        "version: {}\nos: {}\n",
        head["app_version"].as_str().unwrap_or("?"),
        head["os_version"].as_str().unwrap_or("?")
    );
    if let Some(i) = body["termination"]["indicator"].as_str() {
        detail.push_str(&format!("termination: {i}\n"));
    }
    if let Some(m) = body["asi"].as_object().and_then(|a| a.values().next()).and_then(|v| v[0].as_str()) {
        detail.push_str(&format!("reason: {}\n", first_line(m)));
    }
    detail.push_str("stack:\n");
    for f in &frames {
        detail.push_str("  ");
        detail.push_str(f);
        detail.push('\n');
    }
    Some(CrashNote { kind: "crash".into(), message, detail: clip(detail) })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn panic_note_keeps_message_and_place() {
        let n = panic_note("index out of bounds\nsrc/state.rs:12:5 (thread tokio-runtime-worker)");
        assert_eq!(n.kind, "crash");
        assert!(n.message.ends_with("index out of bounds"));
        assert!(n.detail.contains("src/state.rs:12:5"));
    }

    #[test]
    fn metrickit_crash_reads_signal_reason_and_frames() {
        let v: Value = serde_json::from_str(
            r#"{"callStackTree":{"callStacks":[{"threadAttributed":false,"callStackRootFrames":[]},
              {"threadAttributed":true,"callStackRootFrames":[{"binaryName":"libsystem_kernel.dylib","offsetIntoBinaryTextSegment":10,
              "subFrames":[{"binaryName":"AVFCore","offsetIntoBinaryTextSegment":99,"subFrames":[{"binaryName":"FOF Music","offsetIntoBinaryTextSegment":7}]}]}]}]},
              "diagnosticMetaData":{"signal":6,"exceptionType":10,"appBuildVersion":"15",
              "exceptionReason":{"composedMessage":"An AVPlayerItem cannot be associated with more than one instance of AVPlayer"}}}"#,
        )
        .unwrap();
        let n = metrickit_note(&v, false);
        assert_eq!(n.kind, "crash");
        assert_eq!(n.message, "iPhone app crashed (SIGABRT): An AVPlayerItem cannot be associated with more than one instance of AVPlayer");
        assert!(n.detail.contains("first app frame: AVFCore +99"));
        assert!(n.detail.contains("FOF Music +7"));
    }

    #[test]
    fn metrickit_hang() {
        let v: Value = serde_json::from_str(r#"{"callStackTree":{"callStacks":[]},"diagnosticMetaData":{"hangDuration":"4 sec"}}"#).unwrap();
        let n = metrickit_note(&v, true);
        assert_eq!((n.kind.as_str(), n.message.as_str()), ("hang", "iPhone app froze 4 sec"));
    }

    #[test]
    fn ips_report() {
        let text = concat!(
            r#"{"app_name":"FOF Music","app_version":"1.6.27","os_version":"macOS 15.2","bug_type":"309"}"#,
            "\n",
            r#"{"exception":{"type":"EXC_BAD_ACCESS","signal":"SIGSEGV"},"faultingThread":1,
               "usedImages":[{"name":"libsystem_kernel.dylib"},{"name":"libmpv.2.dylib"}],
               "threads":[{"frames":[]},{"frames":[{"imageIndex":0,"imageOffset":5},{"imageIndex":1,"symbol":"mpv_render_context_render"}]}],
               "termination":{"indicator":"Segmentation fault: 11"}}"#
        );
        let n = ips_note(text).unwrap();
        assert_eq!(n.message, "Mac app crashed (EXC_BAD_ACCESS SIGSEGV) in libmpv.2.dylib mpv_render_context_render");
        assert!(n.detail.contains("version: 1.6.27"));
        assert!(n.detail.contains("Segmentation fault: 11"));
    }
}
