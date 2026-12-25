//! How long a song really is, read from the song itself.
//!
//! AVPlayer times YouTube's fragmented MP4 audio at up to twice its length: the `moov` box and the
//! fragments each state a length, and it adds them. The bar then runs at half speed and the song is
//! followed by silence. The queue row usually knows better, but not always: a cached stream, an old
//! download or a card can arrive without a length. The stream's own URL and the file's own index
//! always have one, so they are asked first.

use std::io::{Read, Seek, SeekFrom};

/// "185", "184.6", "3:05" or "1:02:03" in seconds.
pub fn parse(text: &str) -> Option<f64> {
    let parts: Vec<&str> = text.trim().split(':').collect();
    if parts.len() > 3 {
        return None;
    }
    let mut secs = 0.0;
    for p in parts {
        if p.is_empty() || !p.bytes().all(|b| b.is_ascii_digit() || b == b'.') {
            return None;
        }
        secs = secs * 60.0 + p.parse::<f64>().ok()?;
    }
    (secs > 0.0).then_some(secs)
}

/// googlevideo writes the length of what it serves into the URL: `&dur=184.644`, or `/dur/184.644/`
/// in the path style. `None` for a broadcast (`dur=0.000`) and for anything else.
pub fn from_url(url: &str) -> Option<f64> {
    if !url.starts_with("http") || !url.contains("googlevideo.com/") {
        return None;
    }
    let after = ["?dur=", "&dur=", "/dur/"].iter().find_map(|k| url.split_once(k).map(|(_, v)| v))?;
    parse(after.split(['&', '/', '?', '#']).next()?).filter(|s| *s > 1.0)
}

/// The length a fragmented MP4's `sidx` index adds up to: the sum of its fragments, which is the
/// audio there really is. `None` when the file has no index (an ordinary MP4 or MP3 is timed right).
pub fn from_file(path: &str) -> Option<f64> {
    let mut f = std::fs::File::open(path.strip_prefix("file://").unwrap_or(path)).ok()?;
    let mut at = 0u64;
    // ftyp, moov, sidx come before any audio; a handful of boxes is plenty.
    for _ in 0..8 {
        f.seek(SeekFrom::Start(at)).ok()?;
        let mut head = [0u8; 16];
        f.read_exact(&mut head).ok()?;
        let size = match u32::from_be_bytes(head[0..4].try_into().ok()?) {
            1 => u64::from_be_bytes(head[8..16].try_into().ok()?),
            n => n as u64,
        };
        match &head[4..8] {
            b"sidx" if size <= 1 << 20 => {
                f.seek(SeekFrom::Start(at)).ok()?;
                let mut body = vec![0u8; size as usize];
                f.read_exact(&mut body).ok()?;
                return sidx(&body);
            }
            b"mdat" | b"moof" => return None,
            _ if size < 8 => return None,
            _ => at = at.checked_add(size)?,
        }
    }
    None
}

fn sidx(b: &[u8]) -> Option<f64> {
    let u32_at = |i: usize| Some(u32::from_be_bytes(b.get(i..i + 4)?.try_into().ok()?));
    let scale = u32_at(16)?;
    // Two 32-bit fields in version 0, two 64-bit ones in version 1, then reserved(2) count(2).
    let refs = 20 + if *b.get(8)? == 0 { 8 } else { 16 } + 2;
    let count = u16::from_be_bytes(b.get(refs..refs + 2)?.try_into().ok()?) as usize;
    let mut total = 0u64;
    for i in 0..count {
        total += u32_at(refs + 2 + i * 12 + 4)? as u64;
    }
    (scale > 0 && total > 0).then(|| total as f64 / scale as f64)
}

/// What to show and end on. `exact` is read from the stream itself, so the player loses to it as
/// soon as it runs long; the row's length is a rounded (or another cut's) figure, so there the
/// player has to be plainly wrong first.
pub fn real(player: f64, exact: Option<f64>, row: f64) -> f64 {
    if !player.is_finite() || player <= 0.0 {
        return player;
    }
    if let Some(e) = exact {
        return if (player - e).abs() > (e * 0.1).max(3.0) { e } else { player };
    }
    if row > 1.0 && (player - row).abs() / row > 0.34 {
        row
    } else {
        player
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_both_ways_a_length_is_written() {
        assert_eq!(parse("185"), Some(185.0));
        assert_eq!(parse("3:05"), Some(185.0));
        assert_eq!(parse("1:02:03"), Some(3723.0));
        assert_eq!(parse(""), None);
        assert_eq!(parse("LIVE"), None);
        assert_eq!(parse("0"), None);
    }

    #[test]
    fn the_url_states_it() {
        let u = "https://rr3---sn-x.googlevideo.com/videoplayback?expire=1&itag=140&dur=184.644&lmt=2";
        assert_eq!(from_url(u), Some(184.644));
        assert_eq!(from_url("https://r.googlevideo.com/videoplayback/itag/140/dur/184.644/lmt/2"), Some(184.644));
        assert_eq!(from_url("https://r.googlevideo.com/videoplayback?dur=0.000&live=1"), None);
        assert_eq!(from_url("https://example.com/a.mp3?dur=10"), None);
        assert_eq!(from_url("/var/mobile/song.m4a"), None);
    }

    #[test]
    fn a_doubled_song_gets_its_length_back() {
        // "The Most": 6:09 reported for 3:05, with and without a listed length.
        assert_eq!(real(369.3, Some(184.644), 0.0), 184.644);
        assert_eq!(real(369.3, None, 185.0), 185.0);
        assert_eq!(real(184.7, Some(184.644), 185.0), 184.7);
        // The row lists another cut; the stream knows what is playing.
        assert_eq!(real(300.0, Some(299.8), 185.0), 300.0);
        assert_eq!(real(200.0, None, 0.0), 200.0);
        assert_eq!(real(0.0, Some(184.0), 185.0), 0.0);
    }

    #[test]
    fn the_file_index_adds_up() {
        let mut sidx = Vec::new();
        for n in [0u32, 1, 44100] {
            sidx.extend(n.to_be_bytes()); // version/flags, reference id, timescale
        }
        sidx.extend([0u8; 8]); // earliest time, first offset
        sidx.extend([0u8, 0, 0, 3]); // reserved, three fragments
        for d in [441_000u32, 441_000, 220_500] {
            sidx.extend(1000u32.to_be_bytes());
            sidx.extend(d.to_be_bytes());
            sidx.extend(0u32.to_be_bytes());
        }
        let bx = |kind: &[u8; 4], body: &[u8]| {
            let mut v = ((body.len() + 8) as u32).to_be_bytes().to_vec();
            v.extend(kind);
            v.extend(body);
            v
        };
        let mut file = bx(b"ftyp", &[0; 16]);
        file.extend(bx(b"moov", &[0; 300]));
        let plain = [file.clone(), bx(b"mdat", &[0; 64])].concat();
        file.extend(bx(b"sidx", &sidx));
        file.extend(bx(b"moof", &[0; 64]));
        let p = std::env::temp_dir().join(format!("fof-sidx-{}.m4a", std::process::id()));
        std::fs::write(&p, &file).unwrap();
        assert_eq!(from_file(p.to_str().unwrap()), Some(25.0));
        std::fs::write(&p, plain).unwrap();
        assert_eq!(from_file(p.to_str().unwrap()), None);
        std::fs::remove_file(&p).unwrap();
        assert_eq!(from_file("/nope.m4a"), None);
    }
}
