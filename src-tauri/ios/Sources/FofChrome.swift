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

@_cdecl("fof_app_ready")
public func fof_app_ready() {
    DispatchQueue.main.async {
        _ = FofAudio.instance // audio session and lock screen commands ready before the first song
        applyChromeSoon(20)
        NotificationCenter.default.addObserver(
            forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
        ) { _ in _ = applyChrome() }
    }
}
