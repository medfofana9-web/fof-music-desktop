//! DJ Flow: how fast and how lively each song of a playlist is (crates/tempo), and the longer blend
//! while a flow plays. Choosing the order is the UI's (ui/src/lib/flow.ts).

use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;

use tauri::Emitter;

use crate::state::AppState;

/// Seconds two songs overlap in a flow.
pub const BLEND_SECS: f64 = 8.0;
/// About forty seconds of a 128 kbps stream: enough for a beat, small enough for a phone plan.
const READ: u64 = 640 * 1024;
/// googlevideo serves some streams only in pieces this size.
const PIECE: u64 = 256 * 1024;
/// Between two songs. A look-up each is a lot to ask of YouTube at once, and playing comes first.
const REST: Duration = Duration::from_millis(1500);

#[derive(Debug, Clone, Copy, PartialEq, serde::Serialize)]
pub struct Traits {
    pub bpm: f64,
    pub sure: f64,
    pub energy: f64,
}

/// Counts `measure` calls; a newer one ends the one before.
static TURN: AtomicU64 = AtomicU64::new(0);

pub fn stop() {
    TURN.fetch_add(1, Ordering::SeqCst);
}

/// What is known of these songs already.
pub fn known(state: &AppState, ids: &[String]) -> HashMap<String, Traits> {
    ids.iter()
        .filter_map(|id| state.db.song_traits(id).flatten().map(|t| (id.clone(), t)))
        .collect()
}

/// Measure the ones not known yet, one at a time, saying `flow-song` after each.
pub fn measure(state: Arc<AppState>, ids: Vec<String>) {
    let turn = TURN.fetch_add(1, Ordering::SeqCst) + 1;
    tauri::async_runtime::spawn(async move {
        for id in ids {
            if state.db.song_traits(&id).is_some() || crate::local::is_local_song(&id) {
                continue;
            }
            if TURN.load(Ordering::SeqCst) != turn {
                return;
            }
            // Only an answer is kept. A song that couldn't be fetched is asked again another day.
            if let Some(got) = one(&state, &id).await {
                state.db.put_song_traits(&id, got, crate::db::now_secs());
                let _ = state.app.emit(
                    "flow-song",
                    serde_json::json!({ "videoId": id, "traits": got }),
                );
            } else {
                let _ = state
                    .app
                    .emit("flow-song", serde_json::json!({ "videoId": id, "traits": null }));
            }
            tokio::time::sleep(REST).await;
        }
        if TURN.load(Ordering::SeqCst) == turn {
            let _ = state.app.emit("flow-done", ());
        }
    });
}

/// `None`: couldn't be fetched. `Some(None)`: fetched, and there is no beat to read.
async fn one(state: &AppState, id: &str) -> Option<Option<Traits>> {
    let bytes = match crate::yt_offline::local_copy(id) {
        Some(path) => {
            use tokio::io::AsyncReadExt;
            let mut b = Vec::new();
            tokio::fs::File::open(path).await.ok()?.take(READ).read_to_end(&mut b).await.ok()?;
            b
        }
        None => stream_start(state, id).await?,
    };
    let got = tauri::async_runtime::spawn_blocking(move || tempo::from_stream(bytes)).await.ok()?;
    Some(got.map(|t| Traits {
        bpm: (t.bpm as f64 * 10.0).round() / 10.0,
        sure: t.sure as f64,
        energy: t.energy as f64,
    }))
}

async fn stream_start(state: &AppState, id: &str) -> Option<Vec<u8>> {
    let data = state
        .orchestrator
        .resolve(id, false, innertube::AudioQuality::Aac, &state.disabled_clients())
        .await
        .ok()?;
    if data.live || player::is_hls(&data.stream_url) {
        return None;
    }
    let mut out = Vec::with_capacity(READ as usize);
    while (out.len() as u64) < READ {
        let from = out.len() as u64;
        let mut r = crate::http::client()
            .get(&data.stream_url)
            .header("Range", format!("bytes={from}-{}", from + PIECE - 1))
            .header("Accept-Encoding", "identity")
            .timeout(Duration::from_secs(20));
        for (k, v) in &data.headers {
            r = r.header(k.as_str(), v.as_str());
        }
        let res = r.send().await.ok()?;
        if res.status() != reqwest::StatusCode::PARTIAL_CONTENT {
            break;
        }
        let part = res.bytes().await.ok()?;
        let whole = part.len() as u64 == PIECE;
        out.extend_from_slice(&part);
        if !whole {
            break;
        }
    }
    (!out.is_empty()).then_some(out)
}

/// Put the rows after the current one in the order of `ids`. What is not named keeps its place at
/// the end, in the order it had.
pub fn reorder<T>(rows: &mut [T], ids: &[String], id_of: impl Fn(&T) -> &str) {
    let mut at: HashMap<&str, usize> = HashMap::new();
    for (i, id) in ids.iter().enumerate() {
        at.entry(id.as_str()).or_insert(i);
    }
    rows.sort_by_key(|r| at.get(id_of(r)).copied().unwrap_or(usize::MAX));
}

#[cfg(test)]
mod tests {
    #[test]
    fn unnamed_rows_stay_at_the_end_in_order() {
        let mut v = vec!["a", "x", "b", "y", "c"];
        let ids: Vec<String> = ["c", "a", "b"].iter().map(|s| s.to_string()).collect();
        super::reorder(&mut v, &ids, |s| s);
        assert_eq!(v, ["c", "a", "b", "x", "y"]);
    }
}
