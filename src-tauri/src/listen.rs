//! Listen: hear what's playing around you and name it (Shazam's signature, crates/shazam).
//! The same command on the Mac (microphone through cpal) and the iPhone (FofListen.swift).
//! Six seconds first; if that isn't enough, six more and the whole twelve.

use std::sync::atomic::{AtomicBool, Ordering};

static CANCEL: AtomicBool = AtomicBool::new(false);

#[tauri::command]
pub async fn listen_identify() -> Result<Option<shazam::Match>, String> {
    CANCEL.store(false, Ordering::Relaxed);
    let (mut pcm, rate) = record(6.0).await?;
    if CANCEL.load(Ordering::Relaxed) {
        return Ok(None);
    }
    if let Some(m) = shazam::recognize(&shazam::signature(&pcm, rate)).await? {
        return Ok(Some(m));
    }
    let (more, _) = record(6.0).await?;
    if CANCEL.load(Ordering::Relaxed) {
        return Ok(None);
    }
    pcm.extend(more);
    shazam::recognize(&shazam::signature(&pcm, rate)).await
}

#[tauri::command]
pub fn listen_cancel() {
    CANCEL.store(true, Ordering::Relaxed);
    #[cfg(target_os = "ios")]
    unsafe {
        ios::fof_listen_cancel()
    };
}

async fn record(secs: f64) -> Result<(Vec<f32>, u32), String> {
    tauri::async_runtime::spawn_blocking(move || capture(secs))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(target_os = "ios")]
mod ios {
    extern "C" {
        pub fn fof_listen_record(secs: f64, out: *mut f32, cap: usize, rate: *mut f64) -> isize;
        pub fn fof_listen_cancel();
    }
}

#[cfg(target_os = "ios")]
fn capture(secs: f64) -> Result<(Vec<f32>, u32), String> {
    let cap = (secs * 48_000.0 * 2.0) as usize;
    let mut buf = vec![0f32; cap];
    let mut rate = 0f64;
    // SAFETY: Swift writes at most `cap` samples into `buf` and returns how many it wrote.
    let n = unsafe { ios::fof_listen_record(secs, buf.as_mut_ptr(), cap, &mut rate) };
    match n {
        -1 => Err("FOF Music needs the microphone to listen. Turn it on in Settings › FOF Music.".into()),
        n if n < 0 || rate <= 0.0 => Err("The microphone couldn't start. Try again.".into()),
        n => {
            buf.truncate(n as usize);
            Ok((buf, rate as u32))
        }
    }
}

#[cfg(target_os = "macos")]
fn capture(secs: f64) -> Result<(Vec<f32>, u32), String> {
    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    use std::sync::{Arc, Mutex};

    let device = cpal::default_host()
        .default_input_device()
        .ok_or("No microphone found.")?;
    let config = device.default_input_config().map_err(|_| {
        "FOF Music needs the microphone to listen. Turn it on in System Settings › Privacy & Security › Microphone.".to_string()
    })?;
    let rate = config.sample_rate().0;
    let chans = config.channels() as usize;
    let want = (secs * rate as f64) as usize;
    let out = Arc::new(Mutex::new(Vec::<f32>::with_capacity(want)));
    let err = |_| {};
    let stream = match config.sample_format() {
        cpal::SampleFormat::F32 => {
            let out = out.clone();
            device.build_input_stream(
                &config.config(),
                move |data: &[f32], _: &_| push(&out, data.chunks(chans).map(|f| f.iter().sum::<f32>() / chans as f32), want),
                err,
                None,
            )
        }
        cpal::SampleFormat::I16 => {
            let out = out.clone();
            device.build_input_stream(
                &config.config(),
                move |data: &[i16], _: &_| {
                    push(&out, data.chunks(chans).map(|f| f.iter().map(|&s| s as f32 / 32768.0).sum::<f32>() / chans as f32), want)
                },
                err,
                None,
            )
        }
        _ => return Err("This microphone's format isn't supported.".into()),
    }
    .map_err(|_| "The microphone couldn't start. Check System Settings › Privacy & Security › Microphone.".to_string())?;
    stream.play().map_err(|e| e.to_string())?;
    let started = std::time::Instant::now();
    while started.elapsed().as_secs_f64() < secs + 2.0 {
        if CANCEL.load(Ordering::Relaxed) || out.lock().map(|o| o.len() >= want).unwrap_or(true) {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    drop(stream);
    let pcm = std::mem::take(&mut *out.lock().map_err(|_| "recording failed")?);
    Ok((pcm, rate))
}

#[cfg(target_os = "macos")]
fn push(out: &std::sync::Mutex<Vec<f32>>, frames: impl Iterator<Item = f32>, want: usize) {
    if let Ok(mut o) = out.lock() {
        for s in frames {
            if o.len() >= want {
                break;
            }
            o.push(s);
        }
    }
}

#[cfg(not(any(target_os = "macos", target_os = "ios")))]
fn capture(_secs: f64) -> Result<(Vec<f32>, u32), String> {
    Err("Listen works on the Mac and iPhone apps.".into())
}
