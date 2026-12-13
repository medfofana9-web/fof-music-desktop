import AVFoundation

// Listen on the iPhone: record a few seconds from the microphone for listen.rs to fingerprint.
// The audio session switches to play-and-record only for the recording, mixing with whatever else
// is playing, then goes back to exactly what it was, so FOF's own playback is left as it was.

private final class ListenState {
    static var cancelled = false
}

private final class Flag {
    var value = false
}

private final class Accumulator {
    var count = 0
    let lock = NSLock()
}

@_cdecl("fof_listen_cancel")
public func fof_listen_cancel() {
    ListenState.cancelled = true
}

@_cdecl("fof_listen_record")
public func fof_listen_record(
    _ secs: Double,
    _ out: UnsafeMutablePointer<Float>,
    _ cap: Int,
    _ rateOut: UnsafeMutablePointer<Double>
) -> Int {
    ListenState.cancelled = false
    let session = AVAudioSession.sharedInstance()

    let granted = Flag()
    let asked = DispatchSemaphore(value: 0)
    if #available(iOS 17.0, *) {
        AVAudioApplication.requestRecordPermission { ok in granted.value = ok; asked.signal() }
    } else {
        session.requestRecordPermission { ok in granted.value = ok; asked.signal() }
    }
    asked.wait()
    if !granted.value { return -1 }

    let category = session.category
    let mode = session.mode
    let options = session.categoryOptions
    do {
        try session.setCategory(.playAndRecord, mode: .default, options: [.mixWithOthers, .defaultToSpeaker, .allowBluetoothA2DP])
        try session.setActive(true)
    } catch {
        return -2
    }
    defer {
        try? session.setCategory(category, mode: mode, options: options)
        try? session.setActive(true)
    }

    let engine = AVAudioEngine()
    let input = engine.inputNode
    let format = input.outputFormat(forBus: 0)
    let rate = format.sampleRate
    let channels = Int(format.channelCount)
    if rate <= 0 || channels == 0 { return -2 }
    rateOut.pointee = rate
    let want = min(cap, Int(rate * secs))
    let acc = Accumulator()

    input.installTap(onBus: 0, bufferSize: 4096, format: format) { buffer, _ in
        guard let data = buffer.floatChannelData else { return }
        let frames = Int(buffer.frameLength)
        acc.lock.lock()
        defer { acc.lock.unlock() }
        var i = 0
        while i < frames && acc.count < want {
            var sum: Float = 0
            for c in 0..<channels { sum += data[c][i] }
            out[acc.count] = sum / Float(channels)
            acc.count += 1
            i += 1
        }
    }
    engine.prepare()
    do {
        try engine.start()
    } catch {
        input.removeTap(onBus: 0)
        return -2
    }

    let deadline = Date().addingTimeInterval(secs + 3)
    while Date() < deadline && !ListenState.cancelled {
        acc.lock.lock()
        let full = acc.count >= want
        acc.lock.unlock()
        if full { break }
        Thread.sleep(forTimeInterval: 0.05)
    }
    input.removeTap(onBus: 0)
    engine.stop()

    acc.lock.lock()
    let written = acc.count
    acc.lock.unlock()
    return written
}
