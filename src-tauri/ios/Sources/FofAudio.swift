// FOF Music for iPhone: the audio engine behind crates/player-ios and src-tauri/src/ios/media.rs.
//
// One AVQueuePlayer for the life of the process, so two tracks can never play at once. Rust drives
// it through the @_cdecl functions at the bottom of this file and hears back through
// `fof_audio_event`; docs/IOS.md is the contract. The events mirror what libmpv reports on the Mac
// (state.rs reads them unchanged):
//   Playing(bool)  = not paused and something loaded, sent only on a change
//   Paused(bool)   = the pause flag, sent only on a change
//   Advanced       = the queue moved on to the enqueued item (gapless)
//   TrackEnded     = the last item finished and nothing was behind it
//   Looped         = repeat-one started the item over
//
// Ideas carried over from the Capacitor app's FofPlayer.swift: the remote command set, artwork
// fetched off the main thread, interruption and route-change handling.

import AVFoundation
import Foundation
import MediaPlayer
import Network
import UIKit
import UserNotifications

// Rust side (crates/player-ios, src-tauri/src/ios/media.rs). Plain C functions taking a scalar or a
// pointer, which Swift's calling convention passes in the same registers on arm64.
@_silgen_name("fof_audio_event")
private func rust_fof_audio_event(_ kind: Int32, _ value: Double, _ text: UnsafePointer<CChar>?)

@_silgen_name("fof_remote_command")
private func rust_fof_remote_command(_ kind: Int32, _ value: Double)

private enum Ev: Int32 {
    case position = 1, duration, playing, paused, trackEnded, looped, trackFailed
    case audioDeviceLost, lookaheadFailed, error, advanced
}

private func emit(_ kind: Ev, _ value: Double = 0, _ text: String? = nil) {
    if let text = text {
        text.withCString { rust_fof_audio_event(kind.rawValue, value, $0) }
    } else {
        rust_fof_audio_event(kind.rawValue, value, nil)
    }
}

private func log(_ message: String) {
    NSLog("FofAudio: %@", message)
}

/// What Rust asks synchronously (is_idle, is_paused, clock). Written on whichever thread a command
/// arrives on, so a query straight after a command already sees it, the way mpv's properties do.
private final class Shared {
    private let lock = NSLock()
    private var _idle = true
    private var _paused = false
    private var _time = -1.0
    private var _stamp = CACurrentMediaTime()
    private var _rate = 0.0

    var idle: Bool {
        get { lock.lock(); defer { lock.unlock() }; return _idle }
        set { lock.lock(); _idle = newValue; if newValue { _time = -1; _rate = 0 }; lock.unlock() }
    }
    var paused: Bool {
        get { lock.lock(); defer { lock.unlock() }; return _paused }
        set { lock.lock(); _paused = newValue; lock.unlock() }
    }
    /// The playhead at `stamp`, moving at `rate` since.
    func setClock(_ t: Double, rate: Double) {
        lock.lock(); _time = t; _stamp = CACurrentMediaTime(); _rate = rate; lock.unlock()
    }
    var clock: Double {
        lock.lock(); defer { lock.unlock() }
        if _idle || _time < 0 { return -1 }
        return _time + (CACurrentMediaTime() - _stamp) * _rate
    }
}

private let shared = Shared()

final class FofAudio: NSObject {
    static let instance = FofAudio()

    /// Swapped for a fresh one at each crossfade: the outgoing song finishes on the old player while
    /// the incoming one starts on this.
    private var player = AVQueuePlayer()
    /// The item loaded by `load` or reached by an advance, and the lookahead behind it.
    private var current: AVPlayerItem?
    private var next: AVPlayerItem?
    private var gains: [ObjectIdentifier: Float] = [:]
    private var itemObservers: [ObjectIdentifier: NSKeyValueObservation] = [:]
    private var pendingStart: [ObjectIdentifier: Double] = [:]
    /// The song's real length when Rust knows AVPlayer times it wrong (an HE-AAC stream can come out
    /// at twice its length, with silence after the music). Crossfade and the end checks use it.
    private var trueLength: [ObjectIdentifier: Double] = [:]
    /// Keeps the app awake while the next song is fetched after one ended with nothing behind it,
    /// so a locked phone moves on instead of being put to sleep between songs.
    private var bgTask: UIBackgroundTaskIdentifier = .invalid
    private var timeObserver: Any?

    private var userVolume: Float = 1
    private var rate: Float = 1
    private var loopOn = false
    private var paused = false
    // What has been told to Rust, so each event goes out only on a change.
    private var sentPaused = false
    private var sentPlaying = false
    private var lastPosition = -1.0
    private var resumeAfterInterruption = false
    private var sessionActive = false

    // Crossfade (Settings ▸ Playback): the last seconds of a song overlap the next one's start, as
    // Apple Music does. 0 is off, and songs then change gaplessly.
    private var crossfadeSecs = 0.0
    private var fadingOut: AVQueuePlayer?
    private var fadeTimer: Timer?
    // Stall watchdog: a song that never starts (a stream that stopped answering, most often after
    // the phone sat locked) is retried with a fresh address instead of sitting silent forever.
    private var watchdog: Timer?
    private var lastProgress = Date()
    private var lastProgressPos = -1.0
    /// When the crossfade under way began to be heard (nil while it waits for the new song).
    private var fadeBegan: Date?

    private override init() {
        super.init()
        player.actionAtItemEnd = .advance
        player.automaticallyWaitsToMinimizeStalling = true
        timeObserver = player.addPeriodicTimeObserver(
            forInterval: CMTime(seconds: 0.25, preferredTimescale: 600), queue: .main
        ) { [weak self] t in self?.tick(t) }
        let c = NotificationCenter.default
        c.addObserver(self, selector: #selector(itemEnded(_:)), name: .AVPlayerItemDidPlayToEndTime, object: nil)
        c.addObserver(self, selector: #selector(itemFailedMidway(_:)), name: .AVPlayerItemFailedToPlayToEndTime, object: nil)
        c.addObserver(self, selector: #selector(interrupted(_:)), name: AVAudioSession.interruptionNotification, object: nil)
        c.addObserver(self, selector: #selector(routeChanged(_:)), name: AVAudioSession.routeChangeNotification, object: nil)
        c.addObserver(self, selector: #selector(mediaServicesReset(_:)), name: AVAudioSession.mediaServicesWereResetNotification, object: nil)
        configureSession()
        NowPlaying.instance.setUpRemoteCommands()
        let w = Timer(timeInterval: 1, repeats: true) { [weak self] _ in self?.checkStall() }
        RunLoop.main.add(w, forMode: .common)
        watchdog = w
        log("ready")
    }

    // MARK: session

    private func configureSession() {
        do {
            try AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, policy: .longFormAudio)
        } catch {
            log("setCategory failed: \(error.localizedDescription)")
        }
    }

    /// Activated on the first play, not at launch: activating would stop whatever else the phone was
    /// playing the moment the app opened.
    private func activateSession() {
        guard !sessionActive else { return }
        do {
            try AVAudioSession.sharedInstance().setActive(true)
            sessionActive = true
        } catch {
            log("setActive failed: \(error.localizedDescription)")
        }
    }

    // MARK: state -> events

    private func publishState() {
        if paused != sentPaused {
            sentPaused = paused
            emit(.paused, paused ? 1 : 0)
        }
        let playing = !paused && current != nil
        if playing != sentPlaying {
            sentPlaying = playing
            emit(.playing, playing ? 1 : 0)
        }
        NowPlaying.instance.setRate(playing ? 1 : 0, elapsed: currentSeconds())
    }

    private func currentSeconds() -> Double {
        let t = player.currentTime().seconds
        return t.isFinite ? max(0, t) : 0
    }

    private func tick(_ t: CMTime) {
        guard let cur = current else { return }
        let s = t.seconds
        guard s.isFinite else { return }
        if crossfadeSecs > 0, fadingOut == nil, !paused, !loopOn, let n = next, n.status != .failed {
            let d = length(of: cur)
            if d.isFinite, d > crossfadeSecs * 2 + 2, d - s <= crossfadeSecs {
                beginCrossfade()
            }
        }
        shared.setClock(s, rate: (!paused && player.timeControlStatus == .playing) ? Double(player.rate) : 0)
        if abs(s - lastPosition) >= 0.001 {
            lastPosition = s
            emit(.position, s)
        }
    }

    private func applyVolume() {
        if fadingOut != nil { return } // the fade sets both players' volume itself
        let gain = current.flatMap { gains[ObjectIdentifier($0)] } ?? 1
        player.volume = max(0, min(1, userVolume * gain))
    }

    private func startPlayback() {
        activateSession()
        player.defaultRate = rate
        player.play()
        player.rate = rate
    }

    // MARK: items

    private func makeItem(_ urlString: String, _ headersJSON: String, gainDb: Double) -> AVPlayerItem? {
        guard let url = mediaURL(urlString) else { return nil }
        var options: [String: Any] = [:]
        if let data = headersJSON.data(using: .utf8),
           let headers = try? JSONSerialization.jsonObject(with: data) as? [String: String],
           !headers.isEmpty {
            options["AVURLAssetHTTPHeaderFieldsKey"] = headers
        }
        let item = AVPlayerItem(asset: AVURLAsset(url: url, options: options))
        item.audioTimePitchAlgorithm = .timeDomain
        item.preferredForwardBufferDuration = 30
        FofEQ.attach(to: item) // five-band equalizer (FofEQ.swift); a flat curve passes audio untouched
        let id = ObjectIdentifier(item)
        gains[id] = Float(pow(10, gainDb / 20))
        itemObservers[id] = item.observe(\.status, options: [.new]) { [weak self] it, _ in
            DispatchQueue.main.async { self?.statusChanged(it) }
        }
        return item
    }

    private func forget(_ item: AVPlayerItem) {
        let id = ObjectIdentifier(item)
        itemObservers.removeValue(forKey: id)?.invalidate()
        gains.removeValue(forKey: id)
        pendingStart.removeValue(forKey: id)
        trueLength.removeValue(forKey: id)
    }

    /// AVPlayer's length, or the real one when Rust said it is shorter.
    private func length(of item: AVPlayerItem) -> Double {
        let d = item.duration.seconds
        if let t = trueLength[ObjectIdentifier(item)], !d.isFinite || t < d { return t }
        return d
    }

    private func holdAwake() {
        guard bgTask == .invalid else { return }
        bgTask = UIApplication.shared.beginBackgroundTask(withName: "fof-next-song") { [weak self] in self?.letSleep() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 90) { [weak self] in self?.letSleep() }
    }

    private func letSleep() {
        guard bgTask != .invalid else { return }
        UIApplication.shared.endBackgroundTask(bgTask)
        bgTask = .invalid
    }

    private func statusChanged(_ item: AVPlayerItem) {
        switch item.status {
        case .readyToPlay:
            let d = item.duration.seconds
            log("readyToPlay duration=\(d) current=\(item === current) next=\(item === next)")
            if item === current {
                if d.isFinite && d > 0 { emit(.duration, d) }
                if let start = pendingStart.removeValue(forKey: ObjectIdentifier(item)), start > 0.5,
                   currentSeconds() < start - 1 {
                    player.seek(to: CMTime(seconds: start, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero)
                }
            }
        case .failed:
            let message = item.error?.localizedDescription ?? "Couldn't play this track."
            log("item failed: \(message) current=\(item === current) next=\(item === next)")
            failed(item, message)
        default:
            break
        }
    }

    /// An item that cannot play. The lookahead's failure only evicts it; the current one's moves
    /// the queue on, as mpv walks into the next playlist entry.
    private func failed(_ item: AVPlayerItem, _ message: String) {
        if item === next {
            player.remove(item)
            forget(item)
            next = nil
            emit(.lookaheadFailed, 0, message)
        } else if item === current {
            player.remove(item)
            forget(item)
            current = next
            next = nil
            shared.idle = current == nil
            if current == nil { lastPosition = -1; holdAwake() }
            applyVolume()
            emit(.trackFailed, 0, message)
            publishState()
        }
    }

    @objc private func itemFailedMidway(_ n: Notification) {
        guard let item = n.object as? AVPlayerItem else { return }
        let err = (n.userInfo?[AVPlayerItemFailedToPlayToEndTimeErrorKey] as? Error)?.localizedDescription
        DispatchQueue.main.async { self.failed(item, err ?? "The stream stopped.") }
    }

    @objc private func itemEnded(_ n: Notification) {
        guard let item = n.object as? AVPlayerItem else { return }
        DispatchQueue.main.async { self.finish(item, natural: true) }
    }

    /// The song is over: move into the lookahead, or tell Rust the queue ran out. `natural` is
    /// AVPlayer's own end, where AVQueuePlayer has already moved on. Otherwise the song ended
    /// early (its real length passed, or it stalled in its last seconds) and the player is moved
    /// on here, so the screen and the sound never point at different songs.
    private func finish(_ item: AVPlayerItem, natural: Bool) {
        guard item === current else { return }
        log("song ended natural=\(natural) next=\(next != nil) background=\(UIApplication.shared.applicationState == .background)")
        if loopOn {
            player.seek(to: .zero, toleranceBefore: .zero, toleranceAfter: .zero)
            if !paused { player.play(); player.rate = rate }
            lastPosition = -1
            emit(.looped)
            return
        }
        if !natural {
            log("ending early at \(currentSeconds())s of \(length(of: item))s")
            if next != nil, player.currentItem === item {
                player.advanceToNextItem()
            } else {
                player.remove(item)
            }
        }
        forget(item)
        lastProgress = Date()
        lastProgressPos = -1
        if let upcoming = next {
            current = upcoming
            next = nil
            lastPosition = -1
            applyVolume()
            if !paused { startPlayback() }
            emit(.advanced)
            let d = upcoming.duration.seconds
            if upcoming.status == .readyToPlay && d.isFinite && d > 0 { emit(.duration, d) }
        } else {
            current = nil
            lastPosition = -1
            shared.idle = true
            holdAwake()
            emit(.trackEnded)
        }
        publishState()
    }

    /// Rust: the song passed its real length (AVPlayer timed it too long).
    func finishCurrent() {
        guard let c = current, fadingOut == nil else { return }
        finish(c, natural: false)
    }

    func setTrueLength(_ secs: Double) {
        guard let c = current, secs.isFinite, secs > 1 else { return }
        trueLength[ObjectIdentifier(c)] = secs
    }

    // MARK: crossfade

    /// The next song starts on a fresh player while this one plays out on the old, the two volumes
    /// crossing on an equal-power curve. Rust hears `advanced` as at a gapless change, and the
    /// lookahead it primes next goes in behind the new song.
    private func beginCrossfade() {
        guard let outgoing = current, let queued = next else { return }
        let outGain = gains[ObjectIdentifier(outgoing)] ?? 1
        let old = player
        old.remove(queued)
        old.actionAtItemEnd = .pause
        if let o = timeObserver { old.removeTimeObserver(o) }

        let fresh = AVQueuePlayer()
        fresh.actionAtItemEnd = .advance
        fresh.automaticallyWaitsToMinimizeStalling = true
        fresh.volume = 0
        // An item that has been in one player cannot always go into another: the insert can be
        // refused, and the new player then sits empty while the screen already shows the next song.
        // Check, and when it does not take, give the new player its own item for the same address.
        var incoming = queued
        if fresh.canInsert(queued, after: nil) {
            fresh.insert(queued, after: nil)
        }
        if !fresh.items().contains(where: { $0 === queued }) {
            log("crossfade: the next song would not move to the new player, opening it again")
            incoming = rebuilt(queued)
            fresh.insert(incoming, after: nil)
        }
        let inGain = gains[ObjectIdentifier(incoming)] ?? 1
        player = fresh
        timeObserver = fresh.addPeriodicTimeObserver(
            forInterval: CMTime(seconds: 0.25, preferredTimescale: 600), queue: .main
        ) { [weak self] t in self?.tick(t) }
        fadingOut = old
        current = incoming
        next = nil
        lastPosition = -1
        lastProgress = Date()
        lastProgressPos = -1
        startPlayback()
        emit(.advanced)
        let d = incoming.duration.seconds
        if incoming.status == .readyToPlay && d.isFinite && d > 0 { emit(.duration, d) }
        publishState()

        // The fade runs from the moment the new song is heard, so a slow start never cuts the old
        // song off early or swallows the new one's opening. Waits at most 3 seconds for it.
        let total = crossfadeSecs
        let asked = Date()
        fadeBegan = nil
        fadeTimer?.invalidate()
        let timer = Timer(timeInterval: 0.05, repeats: true) { [weak self] tm in
            guard let self = self else { tm.invalidate(); return }
            if self.fadeBegan == nil {
                if fresh.timeControlStatus == .playing || Date().timeIntervalSince(asked) > 3 {
                    self.fadeBegan = Date()
                    log("crossfade: next song \(fresh.timeControlStatus == .playing ? "playing" : "not playing yet") after \(String(format: "%.2f", Date().timeIntervalSince(asked)))s, items=\(fresh.items().count)")
                } else {
                    return
                }
            }
            let x = min(1, Date().timeIntervalSince(self.fadeBegan ?? asked) / total)
            let v = self.userVolume
            old.volume = max(0, min(1, v * outGain * Float(cos(x * .pi / 2))))
            fresh.volume = max(0, min(1, v * inGain * Float(sin(x * .pi / 2))))
            if x >= 1 { self.endCrossfade() }
        }
        RunLoop.main.add(timer, forMode: .common)
        fadeTimer = timer
        log("crossfade \(total)s, new player holds \(fresh.items().count) item(s)")
    }

    /// A new item for the same address and settings as `src`, which is forgotten.
    private func rebuilt(_ src: AVPlayerItem) -> AVPlayerItem {
        let oldId = ObjectIdentifier(src)
        let gain = gains[oldId]
        let real = trueLength[oldId]
        forget(src)
        let item = AVPlayerItem(asset: src.asset)
        item.audioTimePitchAlgorithm = .timeDomain
        item.preferredForwardBufferDuration = 30
        FofEQ.attach(to: item)
        let id = ObjectIdentifier(item)
        gains[id] = gain ?? 1
        if let real = real { trueLength[id] = real }
        itemObservers[id] = item.observe(\.status, options: [.new]) { [weak self] it, _ in
            DispatchQueue.main.async { self?.statusChanged(it) }
        }
        return item
    }

    /// Done fading, or cut short (pause, a new song, stop): the old player goes quiet for good.
    private func endCrossfade() {
        fadeTimer?.invalidate()
        fadeTimer = nil
        guard let old = fadingOut else { return }
        fadingOut = nil
        old.pause()
        for item in old.items() { forget(item) }
        old.removeAllItems()
        applyVolume()
    }

    func setCrossfade(_ secs: Double) {
        crossfadeSecs = secs.isFinite && secs >= 1 ? min(secs, 12) : 0
        if crossfadeSecs == 0 { endCrossfade() }
    }

    // MARK: stall watchdog

    private func checkStall() {
        guard let cur = current, !paused, fadingOut == nil else {
            lastProgress = Date()
            return
        }
        let pos = currentSeconds()
        if abs(pos - lastProgressPos) > 0.05 {
            lastProgressPos = pos
            lastProgress = Date()
            return
        }
        // Stuck in its last seconds (the stream ran out just short of the end AVPlayer expected):
        // the song is over, so move on rather than retry it, which would replay its end in silence.
        let len = length(of: cur)
        if len.isFinite, len > 0, pos >= len - 3, Date().timeIntervalSince(lastProgress) > 2 {
            log("stalled at the end (\(pos)s of \(len)s)")
            finish(cur, natural: false)
            return
        }
        if player.timeControlStatus == .playing {
            lastProgress = Date()
            return
        }
        // Waiting on a song that has not moved for 15 seconds: hand it back to Rust as failed, which
        // fetches a fresh address and starts it again (once), then moves on if that fails too.
        if Date().timeIntervalSince(lastProgress) > 15 {
            log("stalled at \(pos)s, status=\(cur.status.rawValue)")
            lastProgress = Date()
            failed(cur, "The stream stopped answering.")
        }
    }

    // MARK: commands (main thread)

    func load(_ url: String, _ headers: String, start: Double, paused: Bool, gainDb: Double) {
        endCrossfade()
        lastProgress = Date()
        player.removeAllItems()
        if let c = current { forget(c) }
        if let n = next { forget(n) }
        current = nil
        next = nil
        lastPosition = -1
        guard let item = makeItem(url, headers, gainDb: gainDb) else {
            shared.idle = true
            emit(.trackFailed, 0, "This track's address is not valid.")
            publishState()
            return
        }
        current = item
        player.insert(item, after: nil)
        if start > 0 {
            pendingStart[ObjectIdentifier(item)] = start
            player.seek(to: CMTime(seconds: start, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero)
        }
        applyVolume()
        self.paused = paused
        if paused { player.pause(); letSleep() } else {
            startPlayback()
            DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in self?.letSleep() }
        }
        publishState()
    }

    func enqueue(_ url: String, _ headers: String, gainDb: Double) {
        guard current != nil else {
            // Rust would count the next song as ready and wait at the song's end for a hand-off
            // that can never come. Say so, and it loads the next song itself instead.
            log("enqueue with nothing playing, refused")
            emit(.lookaheadFailed, 0, "Nothing is playing to queue behind.")
            return
        }
        if let n = next {
            player.remove(n)
            forget(n)
            next = nil
        }
        guard let item = makeItem(url, headers, gainDb: gainDb) else {
            emit(.lookaheadFailed, 0, "This track's address is not valid.")
            return
        }
        next = item
        player.insert(item, after: current)
        if !player.items().contains(where: { $0 === item }) {
            log("enqueue: the player would not take the next song")
            forget(item)
            next = nil
            emit(.lookaheadFailed, 0, "The player would not queue the next song.")
            return
        }
        log("next song queued (\(player.items().count) in the player)")
    }

    func clearNext() {
        guard let n = next else { return }
        player.remove(n)
        forget(n)
        next = nil
    }

    func play() {
        paused = false
        if current != nil { startPlayback() }
        publishState()
    }

    func pause() {
        paused = true
        endCrossfade()
        player.pause()
        publishState()
    }

    func stop() {
        letSleep()
        endCrossfade()
        player.pause()
        player.removeAllItems()
        if let c = current { forget(c) }
        if let n = next { forget(n) }
        current = nil
        next = nil
        lastPosition = -1
        publishState()
    }

    func seek(_ secs: Double) {
        guard current != nil else { return }
        player.seek(to: CMTime(seconds: secs, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] done in
            guard done, let self = self else { return }
            DispatchQueue.main.async {
                let t = self.currentSeconds()
                self.lastPosition = t
                shared.setClock(t, rate: self.paused ? 0 : Double(self.rate))
                emit(.position, t)
                NowPlaying.instance.setRate(self.paused ? 0 : 1, elapsed: t)
            }
        }
    }

    func setVolume(_ v: Double) {
        userVolume = Float(max(0, min(1, v)))
        applyVolume()
    }

    func setGain(_ db: Double) {
        guard let c = current else { return }
        gains[ObjectIdentifier(c)] = Float(pow(10, db / 20))
        applyVolume()
    }

    func setRate(_ r: Double) {
        rate = Float(max(0.5, min(2, r)))
        player.defaultRate = rate
        if !paused && current != nil { player.rate = rate }
    }

    func setLoop(_ on: Bool) {
        loopOn = on
        // With repeat-one the item must stay, not advance into the lookahead.
        player.actionAtItemEnd = on ? .none : .advance
    }

    // MARK: system events

    @objc private func interrupted(_ n: Notification) {
        guard let raw = n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
        DispatchQueue.main.async {
            if type == .began {
                self.resumeAfterInterruption = !self.paused && self.current != nil
                self.sessionActive = false
                if !self.paused {
                    self.paused = true
                    shared.paused = true
                    self.publishState()
                }
            } else {
                let opts = (n.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt)
                    .map(AVAudioSession.InterruptionOptions.init(rawValue:)) ?? []
                if opts.contains(.shouldResume) && self.resumeAfterInterruption {
                    shared.paused = false
                    self.play()
                }
                self.resumeAfterInterruption = false
            }
        }
    }

    /// Headphones pulled or a Bluetooth device gone: pause, as every iPhone player does.
    @objc private func routeChanged(_ n: Notification) {
        guard let raw = n.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
              AVAudioSession.RouteChangeReason(rawValue: raw) == .oldDeviceUnavailable else { return }
        DispatchQueue.main.async {
            if !self.paused {
                shared.paused = true
                self.pause()
            }
        }
    }

    @objc private func mediaServicesReset(_ n: Notification) {
        DispatchQueue.main.async {
            log("media services were reset")
            self.sessionActive = false
            self.configureSession()
            emit(.audioDeviceLost)
        }
    }
}

// MARK: - Now Playing (lock screen, Control Center, CarPlay)

final class NowPlaying {
    static let instance = NowPlaying()

    private var info: [String: Any] = [:]
    private var artworkURL: String?
    private var artwork: MPMediaItemArtwork?
    private var remoteReady = false

    func setUpRemoteCommands() {
        guard !remoteReady else { return }
        remoteReady = true
        let r = MPRemoteCommandCenter.shared()
        func on(_ cmd: MPRemoteCommand, _ kind: Int32) {
            cmd.isEnabled = true
            cmd.addTarget { _ in rust_fof_remote_command(kind, 0); return .success }
        }
        on(r.playCommand, 1)
        on(r.pauseCommand, 2)
        on(r.togglePlayPauseCommand, 3)
        on(r.nextTrackCommand, 4)
        on(r.previousTrackCommand, 5)
        r.changePlaybackPositionCommand.isEnabled = true
        r.changePlaybackPositionCommand.addTarget { e in
            guard let e = e as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
            rust_fof_remote_command(6, e.positionTime)
            return .success
        }
        r.likeCommand.isEnabled = true
        r.likeCommand.localizedTitle = "Like"
        r.likeCommand.addTarget { _ in rust_fof_remote_command(7, 0); return .success }
        r.skipForwardCommand.preferredIntervals = [15]
        r.skipBackwardCommand.preferredIntervals = [15]
        r.skipForwardCommand.addTarget { _ in rust_fof_remote_command(8, 15); return .success }
        r.skipBackwardCommand.addTarget { _ in rust_fof_remote_command(9, 15); return .success }
        // Previous / next on the lock screen, not 15 second skips.
        r.skipForwardCommand.isEnabled = false
        r.skipBackwardCommand.isEnabled = false
    }

    func set(_ json: String) {
        guard let data = json.data(using: .utf8),
              let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
        var next: [String: Any] = [
            MPMediaItemPropertyTitle: o["title"] as? String ?? "",
            MPMediaItemPropertyArtist: o["artist"] as? String ?? "",
            MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue,
        ]
        if let album = o["album"] as? String { next[MPMediaItemPropertyAlbumTitle] = album }
        if let d = o["duration"] as? Double, d.isFinite, d > 0 { next[MPMediaItemPropertyPlaybackDuration] = d }
        let pos = o["position"] as? Double ?? 0
        next[MPNowPlayingInfoPropertyElapsedPlaybackTime] = pos.isFinite ? pos : 0
        next[MPNowPlayingInfoPropertyPlaybackRate] = o["rate"] as? Double ?? 0
        next[MPNowPlayingInfoPropertyDefaultPlaybackRate] = 1.0
        let art = o["artworkUrl"] as? String
        if art == artworkURL, let artwork = artwork {
            next[MPMediaItemPropertyArtwork] = artwork
        }
        info = next
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
        if let art = art, art != artworkURL {
            artworkURL = art
            artwork = nil
            fetchArtwork(art)
        }
    }

    func setRate(_ rate: Double, elapsed: Double) {
        guard !info.isEmpty else { return }
        info[MPNowPlayingInfoPropertyPlaybackRate] = rate
        info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = elapsed
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }

    func clear() {
        info = [:]
        artworkURL = nil
        artwork = nil
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
    }

    private func fetchArtwork(_ s: String) {
        guard let url = mediaURL(s) else { return }
        URLSession.shared.dataTask(with: url) { data, _, _ in
            guard let data = data, let image = UIImage(data: data) else { return }
            let art = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
            DispatchQueue.main.async {
                guard self.artworkURL == s, !self.info.isEmpty else { return }
                self.artwork = art
                self.info[MPMediaItemPropertyArtwork] = art
                MPNowPlayingInfoCenter.default().nowPlayingInfo = self.info
            }
        }.resume()
    }
}

/// A stream URL or a plain file path: local downloads, imported files and `LOCAL:` songs arrive as
/// raw absolute paths, which `URL(string:)` would take for a relative URL.
func mediaURL(_ s: String) -> URL? {
    if s.contains("://") { return URL(string: s) }
    return URL(fileURLWithPath: s)
}

// MARK: - Notifications and network (src-tauri/src/fof_native.rs)

private final class NetWatch {
    static let instance = NetWatch()
    private let monitor = NWPathMonitor()
    private let lock = NSLock()
    private var kind: Int32 = 0
    private var answered = false
    private let first = DispatchSemaphore(value: 0)

    private init() {
        monitor.pathUpdateHandler = { [weak self] path in
            guard let self = self else { return }
            let k: Int32
            if path.status != .satisfied { k = 3 }
            else if path.usesInterfaceType(.wifi) || path.usesInterfaceType(.wiredEthernet) { k = 1 }
            else if path.usesInterfaceType(.cellular) { k = 2 }
            else { k = 0 }
            self.lock.lock()
            self.kind = k
            let signal = !self.answered
            self.answered = true
            self.lock.unlock()
            if signal { self.first.signal() }
        }
        monitor.start(queue: DispatchQueue(label: "fof.netwatch"))
    }

    /// Waits up to a second for the monitor's first answer. Never called on the main thread.
    func current() -> Int32 {
        lock.lock(); let done = answered; lock.unlock()
        if !done {
            if first.wait(timeout: .now() + 1) == .success { first.signal() }
        }
        lock.lock(); defer { lock.unlock() }
        return kind
    }
}

/// 0 unknown, 1 Wi-Fi, 2 cellular, 3 offline.
@_cdecl("fof_network_kind")
public func fof_network_kind() -> Int32 {
    NetWatch.instance.current()
}

@_cdecl("fof_notify_clear")
public func fof_notify_clear(_ prefix: UnsafePointer<CChar>?) {
    let p = str(prefix)
    let center = UNUserNotificationCenter.current()
    center.getPendingNotificationRequests { pending in
        center.removePendingNotificationRequests(withIdentifiers: pending.map { $0.identifier }.filter { $0.hasPrefix(p) })
    }
}

/// Replaces the pending "prayer-" reminders with `items` ([{id, at (epoch ms), title, body}]) and
/// answers through `done(ctx, scheduled, denied)` exactly once.
@_cdecl("fof_notify_schedule")
public func fof_notify_schedule(
    _ json: UnsafePointer<CChar>?, _ ctx: UnsafeMutableRawPointer?,
    _ done: @escaping @convention(c) (UnsafeMutableRawPointer?, Int32, Bool) -> Void
) {
    let items = (try? JSONSerialization.jsonObject(with: Data(str(json).utf8)) as? [[String: Any]]) ?? []
    let center = UNUserNotificationCenter.current()
    center.getPendingNotificationRequests { pending in
        center.removePendingNotificationRequests(withIdentifiers: pending.map { $0.identifier }.filter { $0.hasPrefix("prayer-") })
        if items.isEmpty { done(ctx, 0, false); return }
        center.requestAuthorization(options: [.alert, .sound]) { ok, _ in
            guard ok else { done(ctx, 0, true); return }
            var n: Int32 = 0
            for it in items.prefix(60) {
                guard let id = it["id"] as? String, let at = it["at"] as? Double,
                      let title = it["title"] as? String, let body = it["body"] as? String else { continue }
                let date = Date(timeIntervalSince1970: at / 1000)
                if date <= Date() { continue }
                let c = UNMutableNotificationContent()
                c.title = title
                c.body = body
                c.sound = .default
                let comps = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: date)
                center.add(UNNotificationRequest(identifier: id, content: c,
                                                 trigger: UNCalendarNotificationTrigger(dateMatching: comps, repeats: false)))
                n += 1
            }
            done(ctx, n, false)
        }
    }
}

// MARK: - C entry points for Rust

private func str(_ p: UnsafePointer<CChar>?) -> String {
    p.map { String(cString: $0) } ?? ""
}

/// Runs on the main thread, creating the engine on first use. Rust calls from its own threads.
private func onMain(_ f: @escaping (FofAudio) -> Void) {
    if Thread.isMainThread {
        f(FofAudio.instance)
    } else {
        DispatchQueue.main.async { f(FofAudio.instance) }
    }
}

@_cdecl("fof_audio_load")
public func fof_audio_load(_ url: UnsafePointer<CChar>?, _ headers: UnsafePointer<CChar>?, _ start: Double, _ paused: Bool, _ gainDb: Double) {
    let (u, h) = (str(url), str(headers))
    shared.idle = false
    shared.paused = paused
    shared.setClock(max(0, start), rate: 0)
    onMain { $0.load(u, h, start: start, paused: paused, gainDb: gainDb) }
}

@_cdecl("fof_audio_enqueue")
public func fof_audio_enqueue(_ url: UnsafePointer<CChar>?, _ headers: UnsafePointer<CChar>?, _ gainDb: Double) {
    let (u, h) = (str(url), str(headers))
    onMain { $0.enqueue(u, h, gainDb: gainDb) }
}

@_cdecl("fof_audio_clear_next")
public func fof_audio_clear_next() {
    onMain { $0.clearNext() }
}

@_cdecl("fof_audio_play")
public func fof_audio_play() {
    shared.paused = false
    onMain { $0.play() }
}

@_cdecl("fof_audio_pause")
public func fof_audio_pause() {
    shared.paused = true
    onMain { $0.pause() }
}

@_cdecl("fof_audio_stop")
public func fof_audio_stop() {
    shared.idle = true
    onMain { $0.stop() }
}

@_cdecl("fof_audio_seek")
public func fof_audio_seek(_ secs: Double) {
    onMain { $0.seek(secs) }
}

@_cdecl("fof_audio_set_volume")
public func fof_audio_set_volume(_ v: Double) {
    onMain { $0.setVolume(v) }
}

@_cdecl("fof_audio_set_rate")
public func fof_audio_set_rate(_ r: Double) {
    onMain { $0.setRate(r) }
}

@_cdecl("fof_audio_set_gain")
public func fof_audio_set_gain(_ db: Double) {
    onMain { $0.setGain(db) }
}

@_cdecl("fof_audio_set_loop")
public func fof_audio_set_loop(_ on: Bool) {
    onMain { $0.setLoop(on) }
}

@_cdecl("fof_audio_set_crossfade")
public func fof_audio_set_crossfade(_ secs: Double) {
    onMain { $0.setCrossfade(secs) }
}

@_cdecl("fof_audio_finish_current")
public func fof_audio_finish_current() {
    onMain { $0.finishCurrent() }
}

@_cdecl("fof_audio_set_true_length")
public func fof_audio_set_true_length(_ secs: Double) {
    onMain { $0.setTrueLength(secs) }
}

@_cdecl("fof_audio_clock")
public func fof_audio_clock() -> Double {
    shared.clock
}

@_cdecl("fof_audio_is_idle")
public func fof_audio_is_idle() -> Bool {
    shared.idle
}

@_cdecl("fof_audio_is_paused")
public func fof_audio_is_paused() -> Bool {
    shared.paused
}

@_cdecl("fof_nowplaying_set")
public func fof_nowplaying_set(_ json: UnsafePointer<CChar>?) {
    let s = str(json)
    DispatchQueue.main.async {
        _ = FofAudio.instance
        NowPlaying.instance.set(s)
    }
}

@_cdecl("fof_open_url")
public func fof_open_url(_ url: UnsafePointer<CChar>?) {
    guard let u = URL(string: str(url)) else { return }
    DispatchQueue.main.async { UIApplication.shared.open(u) }
}

@_cdecl("fof_nowplaying_clear")
public func fof_nowplaying_clear() {
    DispatchQueue.main.async { NowPlaying.instance.clear() }
}
