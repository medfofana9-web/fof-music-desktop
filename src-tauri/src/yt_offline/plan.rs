// The pure half of yt_offline.rs: the index, which songs a collection holds, the job order, and
// the range plan. No I/O, so it is unit-tested on its own (`cargo test` of the app links V8).
use std::collections::{BTreeMap, HashMap, HashSet};

use serde::{Deserialize, Serialize};

/// Bytes per upstream range request. Big enough to sit in googlevideo's full-speed regime, small
/// enough that a dropped connection costs little: the `.part` keeps every finished chunk.
pub const CHUNK: u64 = 2 * 1024 * 1024;

// --- the index (pure) ---------------------------------------------------------------------------

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TrackMeta {
    pub video_id: String,
    pub title: String,
    pub artists: String,
    pub album: String,
    pub duration: String,
    pub thumbnail: String,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    #[default]
    Queued,
    Done,
    Failed,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Track {
    #[serde(flatten)]
    pub meta: TrackMeta,
    pub status: Status,
    /// Downloaded by itself (a song's own Download), not only as part of a collection.
    pub manual: bool,
    pub bytes: u64,
    pub ext: String,
    pub art: bool,
    pub error: String,
    pub attempts: u32,
    /// Unix seconds before which a queued song is not retried (backoff after a network failure).
    pub retry_at: i64,
    /// What the `.part` on disk was started from: a resumed download must be the same stream.
    pub part_itag: i64,
    pub part_total: u64,
    pub added: i64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Collection {
    pub id: String,
    /// "liked", "playlist" or "album".
    pub kind: String,
    pub title: String,
    pub subtitle: String,
    pub thumbnail: String,
    pub tracks: Vec<String>,
    /// Kept by "Keep library downloaded" rather than by its own Download button. A full library
    /// pass drops the automatic ones that left the library.
    pub auto: bool,
    pub added: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Prefs {
    pub keep_library: bool,
    pub wifi_only: bool,
    /// 0 = no cap.
    pub cap_bytes: u64,
}

impl Default for Prefs {
    fn default() -> Self {
        Self { keep_library: false, wifi_only: true, cap_bytes: 0 }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Index {
    pub tracks: BTreeMap<String, Track>,
    pub collections: BTreeMap<String, Collection>,
    pub prefs: Prefs,
}

/// An 11-character YouTube videoId (letters, digits, `-`, `_`). Everything else (`LOCAL:`, `FOF:`,
/// `FOFURL:`) is not a stream this module downloads, and can never name a path.
pub fn is_video_id(id: &str) -> bool {
    id.len() == 11 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

impl Index {
    /// Is the song held by anything: its own download or a kept collection?
    pub fn held(&self, id: &str) -> bool {
        self.tracks.get(id).is_some_and(|t| t.manual)
            || self.collections.values().any(|c| c.tracks.iter().any(|t| t == id))
    }

    /// Queue songs that are not on the device yet; refresh metadata on all. Returns how many were
    /// newly queued. Failed songs are left alone (their Retry is the user's), as Android does.
    pub fn want(&mut self, metas: &[TrackMeta], manual: bool, now: i64) -> usize {
        let mut n = 0;
        for m in metas {
            if !is_video_id(&m.video_id) {
                continue;
            }
            let t = self.tracks.entry(m.video_id.clone()).or_insert_with(|| {
                n += 1;
                Track { meta: TrackMeta { video_id: m.video_id.clone(), ..Default::default() }, added: now, ..Default::default() }
            });
            merge_meta(&mut t.meta, m);
            t.manual |= manual;
        }
        n
    }

    /// Store a collection's track list (replacing the previous one) and queue what is missing.
    pub fn keep_collection(&mut self, mut c: Collection, metas: &[TrackMeta], now: i64) -> usize {
        c.tracks = metas.iter().map(|m| m.video_id.clone()).filter(|v| is_video_id(v)).collect();
        let mut seen = HashSet::new();
        c.tracks.retain(|v| seen.insert(v.clone()));
        if let Some(old) = self.collections.get(&c.id) {
            // Automatic repair is additive even if a provider returned a truncated snapshot.
            if c.auto {
                c.tracks.extend(old.tracks.iter().filter(|id| seen.insert((*id).clone())).cloned());
            }
            c.added = old.added;
            // A collection the user kept by hand stays theirs when the library pass meets it too.
            c.auto &= old.auto;
        } else {
            c.added = now;
        }
        let n = self.want(metas, false, now);
        self.collections.insert(c.id.clone(), c);
        n
    }

    /// Add songs to a kept collection (a like, an add-to-playlist). `None` when it is not kept.
    pub fn add_to_collection(&mut self, id: &str, metas: &[TrackMeta], now: i64) -> Option<usize> {
        let c = self.collections.get_mut(id)?;
        for m in metas {
            if is_video_id(&m.video_id) && !c.tracks.contains(&m.video_id) {
                c.tracks.insert(0, m.video_id.clone());
            }
        }
        Some(self.want(metas, false, now))
    }

    /// Forget a collection; returns the songs no longer held by anything, whose files go.
    pub fn drop_collection(&mut self, id: &str) -> Vec<String> {
        let Some(c) = self.collections.remove(id) else { return Vec::new() };
        self.release(&c.tracks)
    }

    /// Forget songs that nothing holds any more. Returns them.
    pub fn release(&mut self, ids: &[String]) -> Vec<String> {
        let gone: Vec<String> = ids.iter().filter(|v| !self.held(v)).cloned().collect();
        for v in &gone {
            self.tracks.remove(v);
        }
        gone
    }

    /// "Remove download" on songs: no longer manual, out of every collection, gone from the index.
    pub fn remove(&mut self, ids: &[String]) -> Vec<String> {
        for c in self.collections.values_mut() {
            c.tracks.retain(|t| !ids.contains(t));
        }
        for v in ids {
            if let Some(t) = self.tracks.get_mut(v) {
                t.manual = false;
            }
        }
        self.release(ids)
    }

    /// Back to the queue, fresh attempts. Every failed song when `ids` is empty.
    pub fn retry(&mut self, ids: &[String]) -> usize {
        let mut n = 0;
        for (id, t) in self.tracks.iter_mut() {
            if t.status == Status::Failed && (ids.is_empty() || ids.contains(id)) {
                t.status = Status::Queued;
                t.attempts = 0;
                t.retry_at = 0;
                t.error.clear();
                n += 1;
            }
        }
        n
    }

    pub fn bytes(&self) -> u64 {
        self.tracks.values().filter(|t| t.status == Status::Done).map(|t| t.bytes).sum()
    }

    /// `(downloaded, total)` for a collection: the "894 of 895".
    pub fn progress(&self, id: &str) -> (usize, usize) {
        let Some(c) = self.collections.get(id) else { return (0, 0) };
        let done = c
            .tracks
            .iter()
            .filter(|v| self.tracks.get(*v).is_some_and(|t| t.status == Status::Done))
            .count();
        (done, c.tracks.len())
    }

    /// The next songs to start, oldest first, with songs downloaded by hand ahead of the library's.
    /// Skips the ones already running and the ones still backing off.
    pub fn next_jobs(&self, active: &HashSet<String>, slots: usize, now: i64) -> Vec<String> {
        let mut q: Vec<(&String, &Track)> = self
            .tracks
            .iter()
            .filter(|(id, t)| t.status == Status::Queued && t.retry_at <= now && !active.contains(*id))
            .collect();
        // Collections ask for their songs in list order; `added` ties across one call, so the
        // collection order is kept by sorting on the collection position next.
        let pos: HashMap<&str, usize> = self
            .collections
            .values()
            .flat_map(|c| c.tracks.iter().enumerate().map(|(i, v)| (v.as_str(), i)))
            .fold(HashMap::new(), |mut m, (v, i)| {
                m.entry(v).and_modify(|p: &mut usize| *p = (*p).min(i)).or_insert(i);
                m
            });
        q.sort_by_key(|(id, t)| (!t.manual, t.added, pos.get(id.as_str()).copied().unwrap_or(0), (*id).clone()));
        q.into_iter().take(slots).map(|(id, _)| id.clone()).collect()
    }
}

/// Keep what is known: a blank field never overwrites a filled one.
pub fn merge_meta(into: &mut TrackMeta, m: &TrackMeta) {
    for (dst, src) in [
        (&mut into.title, &m.title),
        (&mut into.artists, &m.artists),
        (&mut into.album, &m.album),
        (&mut into.duration, &m.duration),
        (&mut into.thumbnail, &m.thumbnail),
    ] {
        if !src.trim().is_empty() {
            *dst = src.clone();
        }
    }
}

/// The bounded ranges (inclusive) that fetch bytes `from..total`, `chunk` at a time.
pub fn plan_chunks(from: u64, total: u64, chunk: u64) -> Vec<(u64, u64)> {
    let mut out = Vec::new();
    let mut pos = from;
    while pos < total {
        let end = (pos + chunk).min(total) - 1;
        out.push((pos, end));
        pos = end + 1;
    }
    out
}

/// Where a download picks up: the `.part`'s length when it was started from this same stream and is
/// not past the end, otherwise from the top.
pub fn resume_from(part_len: u64, part_itag: i64, part_total: u64, itag: i64, total: u64) -> u64 {
    if part_itag == itag && part_total == total && part_len < total { part_len } else { 0 }
}

/// Seconds to wait before attempt `n` (1-based) after a network failure: 30 s, 1, 2, 4 min…, 30 min max.
pub fn backoff_secs(attempts: u32) -> i64 {
    (30i64 << attempts.saturating_sub(1).min(6)).min(1800)
}

/// A larger square of a YouTube thumbnail, for the artwork kept beside the song.
pub fn art_url(thumb: &str) -> String {
    if thumb.contains("googleusercontent.com") || thumb.contains("ggpht.com") {
        if let Some((base, _)) = thumb.rsplit_once('=') {
            return format!("{base}=w544-h544-l90-rj");
        }
    }
    thumb.to_owned()
}

/// `bytes 0-0/4211234` → 4211234.
pub fn total_from_content_range(v: &str) -> Option<u64> {
    v.rsplit_once('/')?.1.trim().parse().ok().filter(|n| *n > 0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn m(id: &str) -> TrackMeta {
        TrackMeta { video_id: id.into(), title: format!("t{id}"), ..Default::default() }
    }
    const A: &str = "aaaaaaaaaaa";
    const B: &str = "bbbbbbbbbbb";
    const C: &str = "ccccccccccc";

    fn coll(id: &str, auto: bool) -> Collection {
        Collection { id: id.into(), kind: "playlist".into(), auto, ..Default::default() }
    }

    #[test]
    fn video_ids_only() {
        assert!(is_video_id("dQw4w9WgXcQ"));
        for bad in ["", "LOCAL:/x.mp3", "FOF:me:t", "../../etc/pa", "aaaaaaaaaa", "aaaaaaaaaaaa", "aaaa.aaaaaa"] {
            assert!(!is_video_id(bad), "{bad}");
        }
        let mut ix = Index::default();
        assert_eq!(ix.want(&[m("LOCAL:/x.mp3"), m(A)], true, 1), 1);
        assert_eq!(ix.tracks.len(), 1);
    }

    #[test]
    fn collections_hold_songs_and_release_them() {
        let mut ix = Index::default();
        assert_eq!(ix.keep_collection(coll("PL1", false), &[m(A), m(B), m(A)], 1), 2);
        assert_eq!(ix.collections["PL1"].tracks, [A, B], "duplicates kept once");
        ix.keep_collection(coll("PL2", false), &[m(B), m(C)], 2);
        assert!(ix.held(B));
        let gone = ix.drop_collection("PL1");
        assert_eq!(gone, [A], "B is still in PL2");
        assert!(ix.tracks.contains_key(B) && !ix.tracks.contains_key(A));
        // A song downloaded by hand survives its collection.
        ix.want(&[m(C)], true, 3);
        assert!(ix.drop_collection("PL2").iter().all(|v| v != C));
        assert!(ix.tracks.contains_key(C));
    }

    #[test]
    fn automatic_repair_keeps_old_memberships_and_downloads() {
        let mut ix = Index::default();
        ix.keep_collection(coll("LM", true), &[m(A), m(B)], 1);
        ix.tracks.get_mut(A).unwrap().status = Status::Done;
        ix.keep_collection(coll("LM", true), &[m(C), m(B)], 2);
        assert_eq!(ix.collections["LM"].tracks, [C, B, A]);
        assert_eq!(ix.tracks[A].status, Status::Done);
        assert_eq!(ix.tracks.len(), 3);
    }

    #[test]
    fn hand_kept_collection_stays_hand_kept() {
        let mut ix = Index::default();
        ix.keep_collection(coll("PL1", false), &[m(A)], 1);
        ix.keep_collection(coll("PL1", true), &[m(A), m(B)], 5);
        assert!(!ix.collections["PL1"].auto);
        assert_eq!(ix.collections["PL1"].added, 1);
        assert_eq!(ix.tracks.len(), 2);
    }

    #[test]
    fn additions_download_only_into_kept_lists() {
        let mut ix = Index::default();
        assert_eq!(ix.add_to_collection("LM", &[m(A)], 1), None);
        assert!(ix.tracks.is_empty());
        ix.keep_collection(Collection { id: "LM".into(), kind: "liked".into(), ..Default::default() }, &[m(A)], 1);
        assert_eq!(ix.add_to_collection("LM", &[m(B)], 2), Some(1));
        assert_eq!(ix.collections["LM"].tracks, [B, A], "newest like first");
    }

    #[test]
    fn progress_counts_done_of_total() {
        let mut ix = Index::default();
        ix.keep_collection(coll("PL", false), &[m(A), m(B), m(C)], 1);
        ix.tracks.get_mut(A).unwrap().status = Status::Done;
        ix.tracks.get_mut(B).unwrap().status = Status::Done;
        ix.tracks.get_mut(A).unwrap().bytes = 10;
        ix.tracks.get_mut(B).unwrap().bytes = 5;
        assert_eq!(ix.progress("PL"), (2, 3));
        assert_eq!(ix.bytes(), 15);
    }

    #[test]
    fn retry_and_remove() {
        let mut ix = Index::default();
        ix.keep_collection(coll("PL", false), &[m(A), m(B)], 1);
        let t = ix.tracks.get_mut(A).unwrap();
        t.status = Status::Failed;
        t.attempts = 5;
        t.error = "x".into();
        assert_eq!(ix.retry(&[]), 1);
        assert_eq!(ix.tracks[A].status, Status::Queued);
        assert_eq!(ix.tracks[A].attempts, 0);
        assert_eq!(ix.remove(&[A.to_string()]), [A]);
        assert_eq!(ix.collections["PL"].tracks, [B]);
    }

    #[test]
    fn job_order_hand_picked_first_then_list_order() {
        let mut ix = Index::default();
        ix.keep_collection(coll("PL", true), &[m(B), m(A)], 1);
        ix.want(&[m(C)], true, 2);
        let none = HashSet::new();
        assert_eq!(ix.next_jobs(&none, 2, 10), [C, B]);
        let busy: HashSet<String> = [C.to_string()].into();
        assert_eq!(ix.next_jobs(&busy, 2, 10), [B, A]);
        ix.tracks.get_mut(B).unwrap().retry_at = 100;
        assert_eq!(ix.next_jobs(&busy, 2, 10), [A], "B is backing off");
        ix.tracks.get_mut(A).unwrap().status = Status::Done;
        assert!(ix.next_jobs(&busy, 2, 10).is_empty());
    }

    #[test]
    fn chunks_tile_the_file() {
        assert!(plan_chunks(0, 0, 4).is_empty());
        assert_eq!(plan_chunks(0, 10, 4), [(0, 3), (4, 7), (8, 9)]);
        assert_eq!(plan_chunks(4, 10, 4), [(4, 7), (8, 9)]);
        assert_eq!(plan_chunks(0, 8, 4), [(0, 3), (4, 7)]);
        let c = plan_chunks(0, 5 * CHUNK + 1, CHUNK);
        assert_eq!(c.len(), 6);
        assert_eq!(c.last(), Some(&(5 * CHUNK, 5 * CHUNK)));
        assert_eq!(c.iter().map(|(a, b)| b - a + 1).sum::<u64>(), 5 * CHUNK + 1);
    }

    #[test]
    fn resume_only_the_same_stream() {
        assert_eq!(resume_from(500, 140, 1000, 140, 1000), 500);
        assert_eq!(resume_from(500, 141, 1000, 140, 1000), 0, "another itag");
        assert_eq!(resume_from(500, 140, 999, 140, 1000), 0, "another length");
        assert_eq!(resume_from(1000, 140, 1000, 140, 1000), 0, "nothing left means start over");
    }

    #[test]
    fn small_pure_helpers() {
        assert_eq!(backoff_secs(1), 30);
        assert_eq!(backoff_secs(2), 60);
        assert_eq!(backoff_secs(9), 1800);
        assert_eq!(total_from_content_range("bytes 0-0/4211234"), Some(4211234));
        assert_eq!(total_from_content_range("bytes 0-0/*"), None);
        assert_eq!(
            art_url("https://lh3.googleusercontent.com/abc=w60-h60-l90-rj"),
            "https://lh3.googleusercontent.com/abc=w544-h544-l90-rj"
        );
        assert_eq!(art_url("https://i.ytimg.com/vi/x/hq.jpg"), "https://i.ytimg.com/vi/x/hq.jpg");
        let mut t = TrackMeta { title: "Keep".into(), ..Default::default() };
        merge_meta(&mut t, &TrackMeta { title: " ".into(), artists: "X".into(), ..Default::default() });
        assert_eq!((t.title.as_str(), t.artists.as_str()), ("Keep", "X"));
    }

    #[test]
    fn index_round_trips_and_files_are_the_truth() {
        let mut ix = Index::default();
        ix.keep_collection(coll("PL", false), &[m(A)], 1);
        ix.prefs.keep_library = true;
        let back: Index = serde_json::from_str(&serde_json::to_string(&ix).unwrap()).unwrap();
        assert_eq!(back, ix);
        // An older or hand-edited file with missing fields still loads.
        let old: Index = serde_json::from_str(r#"{"tracks":{"aaaaaaaaaaa":{"videoId":"aaaaaaaaaaa"}}}"#).unwrap();
        assert!(old.prefs.wifi_only);
        assert_eq!(old.tracks[A].status, Status::Queued);
    }
}
