//! How fast and how lively a song is, from the start of its AAC-in-MP4 stream (YouTube's itag 140
//! and 139). DJ Flow puts songs in order by it. Pure Rust, so both apps measure the same way.

use rustfft::{num_complex::Complex, FftPlanner};
use symphonia::core::audio::{AudioBufferRef, Signal};
use symphonia::core::codecs::{DecoderOptions, CODEC_TYPE_NULL};
use symphonia::core::conv::FromSample;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Traits {
    /// Beats a minute, 70 to 170.
    pub bpm: f32,
    /// How sure the beat is, 0 to 1. Speech and free time come out near 0.
    pub sure: f32,
    /// How lively it is, 0 (a ballad) to 1.
    pub energy: f32,
}

/// How much of a cut-off MP4 is whole boxes. The reader gives up on a file whose last one is short.
fn whole(b: &[u8]) -> usize {
    let mut at = 0;
    while at + 8 <= b.len() {
        let word = |i: usize| u32::from_be_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]]) as usize;
        let len = match word(at) {
            1 if at + 16 <= b.len() => word(at + 12),
            n => n,
        };
        if len < 8 || at + len > b.len() {
            break;
        }
        at += len;
    }
    at
}

/// Decode as much of a (possibly cut off) MP4 as is there, mono. `None` when there is no AAC in it.
pub fn decode(mut bytes: Vec<u8>, max_secs: f32) -> Option<(Vec<f32>, u32)> {
    bytes.truncate(whole(&bytes));
    let mss = MediaSourceStream::new(Box::new(std::io::Cursor::new(bytes)), Default::default());
    let mut hint = Hint::new();
    hint.with_extension("m4a");
    let mut format = symphonia::default::get_probe()
        .format(&hint, mss, &FormatOptions::default(), &MetadataOptions::default())
        .ok()?
        .format;
    let track = format.tracks().iter().find(|t| t.codec_params.codec != CODEC_TYPE_NULL)?;
    let id = track.id;
    let mut dec =
        symphonia::default::get_codecs().make(&track.codec_params, &DecoderOptions::default()).ok()?;
    let mut out: Vec<f32> = Vec::new();
    let mut rate = 0;
    // The end of a cut-off file is an error like any other: what was read so far is the answer.
    while let Ok(packet) = format.next_packet() {
        if packet.track_id() != id {
            continue;
        }
        let Ok(buf) = dec.decode(&packet) else { continue };
        rate = buf.spec().rate;
        mono(&buf, &mut out);
        if out.len() as f32 > max_secs * rate as f32 {
            break;
        }
    }
    (rate > 0 && !out.is_empty()).then_some((out, rate))
}

fn mono(buf: &AudioBufferRef<'_>, out: &mut Vec<f32>) {
    macro_rules! mix {
        ($b:expr) => {{
            let n = $b.spec().channels.count().max(1);
            let at = out.len();
            out.resize(at + $b.frames(), 0.0);
            for c in 0..n {
                for (o, s) in out[at..].iter_mut().zip($b.chan(c)) {
                    *o += f32::from_sample(*s) / n as f32;
                }
            }
        }};
    }
    match buf {
        AudioBufferRef::F32(b) => mix!(b),
        AudioBufferRef::S16(b) => mix!(b),
        AudioBufferRef::S32(b) => mix!(b),
        AudioBufferRef::F64(b) => mix!(b),
        _ => {}
    }
}

const WIN: usize = 1024;
/// Onset frames a second, whatever the sample rate.
const FPS: f32 = 86.0;

/// Measure `samples`. `None` for less than ten seconds of sound.
pub fn measure(samples: &[f32], rate: u32) -> Option<Traits> {
    // Skip a silent start.
    let start = samples.iter().position(|s| s.abs() > 0.01)?;
    let x = &samples[start..];
    if (x.len() as f32) < 10.0 * rate as f32 {
        return None;
    }
    let hop = (rate as f32 / FPS).round() as usize;
    let fps = rate as f32 / hop as f32;
    let fft = FftPlanner::<f32>::new().plan_fft_forward(WIN);
    let win: Vec<f32> = (0..WIN)
        .map(|i| 0.5 - 0.5 * (2.0 * std::f32::consts::PI * i as f32 / WIN as f32).cos())
        .collect();
    // Bands about a third of an octave wide, so a hi-hat doesn't outvote the drum.
    let hz = rate as f32 / WIN as f32;
    let mut edges = vec![1usize];
    let mut f = 60.0f32;
    while f < 10_000.0f32.min(rate as f32 / 2.0) {
        let b = (f / hz).ceil() as usize;
        if b > *edges.last().unwrap() {
            edges.push(b);
        }
        f *= 1.26;
    }
    let bands = edges.len() - 1;
    let mut prev = vec![0.0f32; bands];
    let mut flux = Vec::with_capacity(x.len() / hop);
    let mut buf = vec![Complex::new(0.0f32, 0.0); WIN];
    let (mut power, mut frames) = (0.0f64, 0usize);
    let mut at = 0;
    while at + WIN <= x.len() {
        let mut p = 0.0;
        for i in 0..WIN {
            let s = x[at + i];
            p += s * s;
            buf[i] = Complex::new(s * win[i], 0.0);
        }
        power += (p / WIN as f32) as f64;
        fft.process(&mut buf);
        let mut up = 0.0;
        for b in 0..bands {
            let e: f32 = buf[edges[b]..edges[b + 1]].iter().map(|c| c.norm_sqr()).sum();
            let l = (1.0 + 1000.0 * e.sqrt() / WIN as f32).ln();
            if frames > 0 {
                up += (l - prev[b]).max(0.0);
            }
            prev[b] = l;
        }
        flux.push(up / bands as f32);
        frames += 1;
        at += hop;
    }
    // Against what is around it (a second), so a loud part doesn't count for more than a quiet one.
    let half = (fps / 2.0) as usize;
    let mut sum = vec![0.0f32; flux.len() + 1];
    for (i, v) in flux.iter().enumerate() {
        sum[i + 1] = sum[i] + v;
    }
    let onset: Vec<f32> = (0..flux.len())
        .map(|i| {
            let (a, b) = (i.saturating_sub(half), (i + half + 1).min(flux.len()));
            (flux[i] - (sum[b] - sum[a]) / (b - a) as f32).max(0.0)
        })
        .collect();

    let ac = |lag: f32| -> f32 {
        let (l, w) = (lag.floor() as usize, lag.fract());
        let n = onset.len().saturating_sub(l + 1);
        let mut s = 0.0;
        for i in 0..n {
            s += onset[i] * (onset[i + l] * (1.0 - w) + onset[i + l + 1] * w);
        }
        s / n.max(1) as f32
    };
    let zero = onset.iter().map(|v| v * v).sum::<f32>() / onset.len() as f32;
    if zero <= 0.0 {
        return None;
    }
    let mut best = (0.0f32, 0.0f32, 0.0f32);
    let mut bpm = 60.0f32;
    while bpm <= 200.0 {
        let lag = 60.0 * fps / bpm;
        // A beat repeats at two and four times its length too.
        let raw = (ac(lag) + 0.5 * ac(lag * 2.0) + 0.25 * ac(lag * 4.0)) / 1.75 / zero;
        let d = (bpm / 112.0).log2() / 0.75;
        let score = raw * (-0.5 * d * d).exp();
        if score > best.0 {
            best = (score, bpm, raw);
        }
        bpm += 0.5;
    }
    let mut bpm = best.1;
    while bpm < 70.0 {
        bpm *= 2.0;
    }
    while bpm > 170.0 {
        bpm /= 2.0;
    }
    let rms_db = 10.0 * ((power / frames as f64) as f32).max(1e-9).log10();
    let busy = onset.iter().sum::<f32>() / onset.len() as f32;
    let part = |v: f32, lo: f32, hi: f32| ((v - lo) / (hi - lo)).clamp(0.0, 1.0);
    let sure = best.2.clamp(0.0, 1.0);
    let energy = 0.4 * part(rms_db, -28.0, -10.0)
        + 0.35 * part(busy, 0.03, 0.16)
        + 0.25 * part(bpm, 75.0, 135.0) * part(sure, 0.05, 0.25);
    Some(Traits { bpm, sure, energy })
}

/// Both steps: the first minute and a half of a stream.
pub fn from_stream(bytes: Vec<u8>) -> Option<Traits> {
    let (x, rate) = decode(bytes, 90.0)?;
    measure(&x, rate)
}

#[cfg(test)]
mod tests {
    use super::*;
    /// A click track with some noise under it.
    fn clicks(bpm: f32, secs: f32) -> Vec<f32> {
        let rate = 44_100.0;
        let mut seed = 1u32;
        (0..(secs * rate) as usize)
            .map(|i| {
                let t = i as f32 / rate;
                let since = t % (60.0 / bpm);
                seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                let noise = (seed >> 16) as f32 / 65_536.0 - 0.5;
                (t * 2.0 * std::f32::consts::PI * 80.0).sin() * (-since * 18.0).exp() * 0.6
                    + noise * ((-since * 60.0).exp() * 0.4 + 0.01)
            })
            .collect()
    }
    #[test]
    fn hears_the_beat() {
        for want in [75.0, 92.0, 104.0, 120.0, 128.0, 150.0] {
            let got = measure(&clicks(want, 30.0), 44_100).unwrap();
            assert!((got.bpm - want).abs() < 1.5, "{want} came out as {got:?}");
            assert!(got.sure > 0.3, "{got:?}");
        }
    }
    #[test]
    fn says_nothing_of_nothing() {
        assert_eq!(measure(&vec![0.0; 44_100 * 20], 44_100), None);
        assert_eq!(measure(&clicks(100.0, 5.0), 44_100), None);
        assert_eq!(decode(b"not a song".to_vec(), 10.0), None);
    }
}
