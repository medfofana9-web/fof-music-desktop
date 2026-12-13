//! Phone services the FOF features ask for (ui/src/lib/fof/native.ts): prayer reminders as local
//! notifications, and whether the network is Wi-Fi or cellular. On iPhone they are answered by
//! FofAudio.swift (UNUserNotificationCenter, NWPathMonitor). Everywhere else each command answers
//! "isn't registered on this platform", which native.ts reads as "unavailable", the same as before
//! the commands existed.

#[derive(serde::Deserialize, serde::Serialize)]
pub struct Alert {
    pub id: String,
    /// Epoch milliseconds.
    pub at: f64,
    pub title: String,
    pub body: String,
}

#[derive(serde::Serialize)]
#[cfg_attr(not(target_os = "ios"), allow(dead_code))]
pub struct Scheduled {
    scheduled: u32,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    denied: bool,
}

#[cfg(target_os = "ios")]
mod ios {
    use std::ffi::{c_char, c_void, CString};

    pub type Done = extern "C" fn(ctx: *mut c_void, scheduled: i32, denied: bool);

    extern "C" {
        pub fn fof_notify_schedule(json: *const c_char, ctx: *mut c_void, done: Done);
        pub fn fof_notify_clear(prefix: *const c_char);
        pub fn fof_network_kind() -> i32;
        pub fn fof_eq_set(json: *const c_char);
        pub fn fof_eq_get(out: *mut c_char, cap: i32);
    }

    pub extern "C" fn finished(ctx: *mut c_void, scheduled: i32, denied: bool) {
        // SAFETY: `ctx` is the Box made in `schedule`, handed back exactly once by Swift.
        let tx = unsafe { Box::from_raw(ctx as *mut tokio::sync::oneshot::Sender<(u32, bool)>) };
        let _ = tx.send((scheduled.max(0) as u32, denied));
    }

    pub fn cstring(s: &str) -> CString {
        CString::new(s.replace('\0', "")).unwrap_or_default()
    }
}

#[tauri::command]
pub async fn fof_notify_schedule(items: Vec<Alert>) -> Result<Scheduled, String> {
    #[cfg(target_os = "ios")]
    {
        let json = serde_json::to_string(&items).map_err(|e| e.to_string())?;
        let json = ios::cstring(&json);
        let (tx, rx) = tokio::sync::oneshot::channel::<(u32, bool)>();
        let ctx = Box::into_raw(Box::new(tx)) as *mut std::ffi::c_void;
        unsafe { ios::fof_notify_schedule(json.as_ptr(), ctx, ios::finished) };
        let (scheduled, denied) = rx.await.map_err(|_| "notifications did not answer".to_string())?;
        Ok(Scheduled { scheduled, denied })
    }
    #[cfg(not(target_os = "ios"))]
    {
        let _ = items;
        Err("fof_notify_schedule isn't registered on this platform".into())
    }
}

#[tauri::command]
pub async fn fof_notify_clear(prefix: String) -> Result<(), String> {
    #[cfg(target_os = "ios")]
    {
        let prefix = ios::cstring(&prefix);
        unsafe { ios::fof_notify_clear(prefix.as_ptr()) };
        Ok(())
    }
    #[cfg(not(target_os = "ios"))]
    {
        let _ = prefix;
        Err("fof_notify_clear isn't registered on this platform".into())
    }
}


/// The network right now, for Rust callers (the YouTube download queue): 1 Wi-Fi, 2 cellular,
/// 3 none, 0 unknown. Blocking: NWPathMonitor's first answer can take a moment. Off the phone
/// there is no monitor, and 0 is returned.
pub(crate) fn network_kind_code() -> i32 {
    #[cfg(target_os = "ios")]
    {
        unsafe { ios::fof_network_kind() }
    }
    #[cfg(not(target_os = "ios"))]
    {
        0
    }
}

#[tauri::command]
pub async fn fof_network_kind() -> Result<String, String> {
    #[cfg(target_os = "ios")]
    {
        // NWPathMonitor's first answer can take a moment; Swift waits for it briefly.
        let kind = tauri::async_runtime::spawn_blocking(|| unsafe { ios::fof_network_kind() })
            .await
            .unwrap_or(0);
        Ok(match kind {
            1 => "wifi",
            2 => "cellular",
            3 => "none",
            _ => "unknown",
        }
        .to_owned())
    }
    #[cfg(not(target_os = "ios"))]
    Err("fof_network_kind isn't registered on this platform".into())
}

/// The phone's five-band equalizer (FofEQ.swift): 60 Hz, 250 Hz, 1 kHz, 4 kHz, 12 kHz, in dB.
#[tauri::command]
pub async fn fof_eq_get() -> Result<Vec<f64>, String> {
    #[cfg(target_os = "ios")]
    {
        let mut buf = [0 as std::ffi::c_char; 128];
        unsafe { ios::fof_eq_get(buf.as_mut_ptr(), buf.len() as i32) };
        let text = unsafe { std::ffi::CStr::from_ptr(buf.as_ptr()) }.to_string_lossy().into_owned();
        serde_json::from_str(&text).map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "ios"))]
    Err("fof_eq_get isn't registered on this platform".into())
}

#[tauri::command]
pub async fn fof_eq_set(gains: Vec<f64>) -> Result<(), String> {
    if gains.len() != 5 || gains.iter().any(|g| !g.is_finite()) {
        return Err("five finite band gains expected".into());
    }
    #[cfg(target_os = "ios")]
    {
        let json = serde_json::to_string(&gains).map_err(|e| e.to_string())?;
        let c = ios::cstring(&json);
        unsafe { ios::fof_eq_set(c.as_ptr()) };
        Ok(())
    }
    #[cfg(not(target_os = "ios"))]
    Err("fof_eq_set isn't registered on this platform".into())
}
