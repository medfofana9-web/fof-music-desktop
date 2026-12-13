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
// the app comes forward, and every 4 s while it is in front, ask the page for a heartbeat; no answer
// (or the content-process-terminated error) reloads it. The page rebuilds its state from Rust.

private var checking = false
private var lastReload = Date.distantPast
private var misses = 0

private func pageAlive(_ web: WKWebView, _ done: @escaping (Bool) -> Void) {
    var answered = false
    web.evaluateJavaScript("document.body && document.body.childElementCount > 0 ? 1 : 0") { result, error in
        answered = true
        if let e = error as? WKError, e.code == .webContentProcessTerminated { done(false); return }
        if error != nil { done(true); return } // a script error is not a dead page
        done((result as? Int ?? 0) == 1)
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 6) { if !answered { done(false) } }
}

private func checkPages() {
    guard !checking, UIApplication.shared.applicationState == .active else { return }
    checking = true
    var all: [WKWebView] = []
    for scene in UIApplication.shared.connectedScenes {
        guard let ws = scene as? UIWindowScene else { continue }
        for window in ws.windows { all.append(contentsOf: webViews(in: window)) }
    }
    guard let web = all.first else { checking = false; return }
    var settled = false
    pageAlive(web) { alive in
        guard !settled else { return }
        settled = true
        checking = false
        // A busy page can miss one heartbeat; two in a row (or a terminated process) is a dead page.
        misses = alive ? 0 : misses + 1
        if misses >= 2 && Date().timeIntervalSince(lastReload) > 15 {
            misses = 0
            lastReload = Date()
            NSLog("[FofChrome] page did not answer, reloading")
            if web.url != nil { web.reload() } else { web.reloadFromOrigin() }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { _ = applyChrome() }
        }
    }
}

@_cdecl("fof_app_ready")
public func fof_app_ready() {
    DispatchQueue.main.async {
        _ = FofAudio.instance // audio session and lock screen commands ready before the first song
        applyChromeSoon(20)
        NotificationCenter.default.addObserver(
            forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
        ) { _ in
            _ = applyChrome()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { checkPages() }
        }
        // Give the first load time to paint, then keep an eye on it while the app is in front.
        DispatchQueue.main.asyncAfter(deadline: .now() + 12) {
            Timer.scheduledTimer(withTimeInterval: 4, repeats: true) { _ in checkPages() }
        }
    }
}
