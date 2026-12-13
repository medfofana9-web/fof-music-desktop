// FofChrome: the window around the web UI on iPhone.
//
// Tauri's WKWebView lets its scroll view adjust content insets for the safe areas, which shrinks the
// page above the home indicator and leaves a white strip under the tab bar, and it reports zero for
// env(safe-area-inset-*). The phone shell pads itself by those values (ui/src/routes/phone.css), so
// the web view must cover the whole screen and leave the insets to the page. The app is dark like
// the Mac app, so the window and web view backgrounds are black and never flash white.
//
// Rust calls fof_app_ready() once, from the player's constructor at startup.

import UIKit
import WebKit

private let ink = UIColor(red: 0.039, green: 0.039, blue: 0.043, alpha: 1)

private func webViews(in view: UIView) -> [WKWebView] {
    var found: [WKWebView] = []
    if let w = view as? WKWebView { found.append(w) }
    for sub in view.subviews { found.append(contentsOf: webViews(in: sub)) }
    return found
}

private func applyChrome() -> Bool {
    var touched = false
    for scene in UIApplication.shared.connectedScenes {
        guard let ws = scene as? UIWindowScene else { continue }
        for window in ws.windows {
            window.overrideUserInterfaceStyle = .dark
            window.backgroundColor = ink
            window.rootViewController?.view.backgroundColor = ink
            for web in webViews(in: window) {
                web.isOpaque = false
                web.backgroundColor = ink
                web.scrollView.backgroundColor = ink
                web.scrollView.contentInsetAdjustmentBehavior = .never
                web.scrollView.bounces = false
                if let host = web.superview, web.frame != host.bounds {
                    web.frame = host.bounds
                    web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
                }
                touched = true
            }
        }
    }
    return touched
}

private func applyChromeSoon(_ triesLeft: Int) {
    if applyChrome() && triesLeft < 18 { return } // found it, and once more after the first load
    guard triesLeft > 0 else { return }
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { applyChromeSoon(triesLeft - 1) }
}

// MARK: blank-screen watchdog
//
// iOS can end a WKWebView's web content process (memory pressure, a long stay in the background).
// The audio keeps playing (it is native), but the page goes black and nothing reloads it. Each time
// the app comes forward, and every 2.5 s while it is in front, ask the page for a heartbeat; no answer
// (or the content-process-terminated error) reloads it. The page rebuilds its state from Rust.

private var checking = false
private var lastReload = Date.distantPast
private var misses = 0
private var readyAt = Date.distantFuture   // set in fof_app_ready; no verdicts while the first load paints
private var comingBack = false             // the first look after returning from the background

private func pageAlive(_ web: WKWebView, _ done: @escaping (_ alive: Bool, _ killed: Bool) -> Void) {
    var answered = false
    // The phone shell, not just <body>: body always holds SvelteKit's wrapper div, so a page that
    // came back empty (or never drew) used to count as alive and stayed black.
    web.evaluateJavaScript("document.querySelector('[data-phone-shell]') ? 1 : 0") { result, error in
        answered = true
        if let e = error as? WKError, e.code == .webContentProcessTerminated { done(false, true); return }
        // Our one-liner cannot throw, so any other error means the page is not there to answer.
        if let e = error as? WKError, e.code == .javaScriptExceptionOccurred { done(true, false); return }
        if error != nil { done(false, true); return }
        done((result as? Int ?? 0) == 1, false)
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 4) { if !answered { done(false, false) } }
}

private func checkPages() {
    guard !checking, UIApplication.shared.applicationState == .active,
          Date().timeIntervalSince(readyAt) > 10 else { return }
    checking = true
    var all: [WKWebView] = []
    for scene in UIApplication.shared.connectedScenes {
        guard let ws = scene as? UIWindowScene else { continue }
        for window in ws.windows { all.append(contentsOf: webViews(in: window)) }
    }
    guard let web = all.first else { checking = false; return }
    var settled = false
    pageAlive(web) { alive, killed in
        guard !settled else { return }
        settled = true
        checking = false
        // A busy page can miss one heartbeat; two in a row is a dead page. A terminated web process
        // is dead at once: reload now instead of leaving the screen black for another round.
        // Coming back from the background to an empty page is the black screen itself (iOS ended the
        // page while the music played on): no second look, reload now.
        let back = comingBack
        comingBack = false
        misses = alive ? 0 : misses + (killed || back ? 2 : 1)
        if misses >= 2 && Date().timeIntervalSince(lastReload) > 10 {
            misses = 0
            lastReload = Date()
            NSLog("[FofChrome] page did not answer, reloading")
            if web.url != nil { web.reload() } else { web.reloadFromOrigin() }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { _ = applyChrome() }
        }
    }
}

// MARK: blank-screen check by looking
//
// The heartbeat above only asks the page whether it is there. After a stay in the background iOS
// can also leave a living page undrawn: the page answers, the screen stays black, the music plays
// on. So on every return, look at the screen itself. The app always shows something (cover art,
// titles, the tab bar), so a screen of one flat dark colour is not drawn. First ask the page to
// draw again; if it is still flat a moment later, reload it.

private func screenIsFlat(_ web: WKWebView) -> Bool {
    let w = 24, h = 52
    var px = [UInt8](repeating: 0, count: w * h * 4)
    let drawn: Bool = px.withUnsafeMutableBytes { buf in
        guard let ctx = CGContext(
            data: buf.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
            space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ) else { return false }
        UIGraphicsPushContext(ctx)
        ctx.translateBy(x: 0, y: CGFloat(h))
        ctx.scaleBy(x: 1, y: -1)
        let ok = web.drawHierarchy(in: CGRect(x: 0, y: 0, width: w, height: h), afterScreenUpdates: false)
        UIGraphicsPopContext()
        return ok
    }
    guard drawn else { return false } // no picture to judge by: leave it to the heartbeat
    var lo = 255, hi = 0
    for i in stride(from: 0, to: px.count, by: 4) {
        let v = Int(max(px[i], px[i + 1], px[i + 2]))
        lo = min(lo, v)
        hi = max(hi, v)
    }
    return hi < 40 && hi - lo < 14
}

private func nudge(_ web: WKWebView) {
    web.setNeedsLayout()
    web.layoutIfNeeded()
    web.evaluateJavaScript(
        "(()=>{const r=document.documentElement;r.style.transform='translateZ(0)';requestAnimationFrame(()=>{r.style.transform='';window.dispatchEvent(new Event('resize'))});return 1})()"
    ) { _, _ in }
}

// While the app stays in front it only nudges: a reload is kept for the return from the
// background, so a screen that is dark on purpose can never set off a reload loop.
private func lookAtScreen(_ triesLeft: Int, mayReload: Bool) {
    guard UIApplication.shared.applicationState == .active,
          Date().timeIntervalSince(readyAt) > 10 else { return }
    var all: [WKWebView] = []
    for scene in UIApplication.shared.connectedScenes {
        guard let ws = scene as? UIWindowScene else { continue }
        for window in ws.windows { all.append(contentsOf: webViews(in: window)) }
    }
    guard let web = all.first, screenIsFlat(web) else { return }
    if triesLeft > 0 {
        NSLog("[FofChrome] screen is blank, asking the page to draw")
        nudge(web)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { lookAtScreen(triesLeft - 1, mayReload: mayReload) }
    } else if mayReload && Date().timeIntervalSince(lastReload) > 10 {
        NSLog("[FofChrome] screen still blank, reloading")
        lastReload = Date()
        misses = 0
        if web.url != nil { web.reload() } else { web.reloadFromOrigin() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { _ = applyChrome() }
    }
}

@_cdecl("fof_app_ready")
public func fof_app_ready() {
    DispatchQueue.main.async {
        _ = FofAudio.instance // audio session and lock screen commands ready before the first song
        applyChromeSoon(20)
        readyAt = Date()
        NotificationCenter.default.addObserver(
            forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
        ) { _ in
            _ = applyChrome()
            comingBack = true
            checkPages()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { lookAtScreen(1, mayReload: true) }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { checkPages() } // the second look
        }
        // Give the first load time to paint, then keep an eye on it while the app is in front.
        DispatchQueue.main.asyncAfter(deadline: .now() + 12) {
            Timer.scheduledTimer(withTimeInterval: 2.5, repeats: true) { _ in
                checkPages()
                lookAtScreen(1, mayReload: false)
            }
        }
    }
}
