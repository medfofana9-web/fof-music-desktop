//! FOF Music's Listen: hear a song, name it.
//!
//! The audio signature is Shazam's own format, generated the way SongRec does it (the algorithm,
//! signature and window modules are ported from SongRec, GPL-3.0, by Marin M.). The lookup asks
//! Shazam's public recognition endpoint, as SongRec does; it is unofficial and can change.

mod algorithm;
mod hanning;
mod signature_format;
mod user_agent;

use rand::seq::IndexedRandom;
use serde::Serialize;
use serde_json::{json, Value};
use std::time::SystemTime;

pub use signature_format::DecodedSignature;

/// What Shazam says the song is.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Match {
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub cover: Option<String>,
    pub isrc: Option<String>,
    pub link: Option<String>,
}

/// Mono samples at any rate → Shazam's signature (it wants 16 kHz; this resamples).
pub fn signature(samples: &[f32], sample_rate: u32) -> DecodedSignature {
    let pcm = resample_16k(samples, sample_rate);
    algorithm::SignatureGenerator::make_signature_from_buffer(&pcm)
}

/// Averaging resampler: good enough for a fingerprint, which only reads peaks below 5.5 kHz.
fn resample_16k(samples: &[f32], rate: u32) -> Vec<f32> {
    if rate == 16_000 || samples.is_empty() {
        return samples.to_vec();
    }
    let step = rate as f64 / 16_000.0;
    let n = (samples.len() as f64 / step) as usize;
    let mut out = Vec::with_capacity(n);
    for i in 0..n {
        let a = (i as f64 * step) as usize;
        let b = (((i + 1) as f64 * step) as usize).clamp(a + 1, samples.len());
        let sum: f32 = samples[a..b].iter().sum();
        out.push(sum / (b - a) as f32);
    }
    out
}

/// Asks Shazam. `Ok(None)` when it heard nothing it knows.
pub async fn recognize(sig: &DecodedSignature) -> Result<Option<Match>, String> {
    let ts = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis() as u64;
    let body = json!({
        "geolocation": { "altitude": 300, "latitude": 45, "longitude": 2 },
        "signature": {
            "samplems": (sig.number_samples as f32 / sig.sample_rate_hz as f32 * 1000.) as u32,
            "timestamp": ts,
            "uri": sig.encode_to_uri().map_err(|e| e.to_string())?
        },
        "timestamp": ts,
        "timezone": "America/Indiana/Indianapolis"
    });
    let url = format!(
        "https://amp.shazam.com/discovery/v5/en/US/android/-/tag/{}/{}?sync=true&webv3=true&sampling=true&connected=&shazamapiversion=v3&sharehub=true&video=v3",
        uuid::Uuid::new_v4().hyphenated().to_string().to_uppercase(),
        uuid::Uuid::new_v4().hyphenated()
    );
    let ua = user_agent::USER_AGENTS.choose(&mut rand::rng()).copied().unwrap_or("Dalvik/2.1.0");
    let resp = reqwest::Client::new()
        .post(url)
        .header("User-Agent", ua)
        .header("Content-Language", "en_US")
        .json(&body)
        .timeout(std::time::Duration::from_secs(20))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if resp.status().as_u16() == 429 {
        return Err("Too many tries in a row. Wait a minute and try again.".into());
    }
    let v: Value = resp.json().await.map_err(|e| e.to_string())?;
    Ok(parse(&v))
}

fn parse(v: &Value) -> Option<Match> {
    let track = v.get("track")?;
    let s = |p: &str| track.pointer(p).and_then(Value::as_str).map(str::to_string);
    let album = track
        .pointer("/sections/0/metadata")
        .and_then(Value::as_array)
        .and_then(|m| m.iter().find(|x| x.get("title").and_then(Value::as_str) == Some("Album")))
        .and_then(|x| x.get("text").and_then(Value::as_str))
        .map(str::to_string);
    Some(Match {
        title: s("/title")?,
        artist: s("/subtitle").unwrap_or_default(),
        album,
        cover: s("/images/coverarthq").or_else(|| s("/images/coverart")),
        isrc: s("/isrc"),
        link: s("/url"),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn silence_makes_a_valid_empty_signature() {
        let sig = signature(&vec![0.0; 48_000 * 3], 48_000);
        assert_eq!(sig.sample_rate_hz, 16_000);
        assert!(sig.encode_to_uri().unwrap().starts_with("data:audio/vnd.shazam.sig;base64,"));
    }

    #[test]
    fn a_tone_finds_peaks() {
        let rate = 16_000.0;
        let pcm: Vec<f32> = (0..16_000 * 6)
            .map(|i| {
                let t = i as f32 / rate;
                0.5 * (2.0 * std::f32::consts::PI * (440.0 + 220.0 * (t * 0.7).sin()) * t).sin()
            })
            .collect();
        let sig = signature(&pcm, 16_000);
        let peaks: usize = sig.frequency_band_to_sound_peaks.iter().map(Vec::len).sum();
        assert!(peaks > 0);
    }

    #[test]
    fn parses_a_shazam_answer() {
        let v = json!({"track": {"title": "Save Your Tears", "subtitle": "The Weeknd",
            "images": {"coverarthq": "https://x/y.jpg"}, "isrc": "USUG12004749",
            "sections": [{"metadata": [{"title": "Album", "text": "After Hours"}]}]}});
        let m = parse(&v).unwrap();
        assert_eq!(m.title, "Save Your Tears");
        assert_eq!(m.album.as_deref(), Some("After Hours"));
        assert!(parse(&json!({"matches": []})).is_none());
    }
}
