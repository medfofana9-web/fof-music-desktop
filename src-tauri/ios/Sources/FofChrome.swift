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
    // Dec 13 2026 (the black screen): only the app's own page may be made full screen. The hidden
    // helper pages (the 1x1 cipher page, built the first time a YouTube song plays) used to be
    // stretched to fill the window too, every time the app came back to the foreground; with their
    // dark background they covered the whole app while the music kept playing underneath.
    let main = mainPage()
    for scene in UIApplication.shared.connectedScenes {
        guard let ws = scene as? UIWindowScene else { continue }
        for window in ws.windows {
            let pages = webViews(in: window)
            if pages.isEmpty {
                // THE black screen (found Dec 13 2026 from the simulator log): iOS keeps its own
                // transparent windows above the app (keyboard and text effects, level 10). This code
                // used to paint every window dark, so that empty top window became a dark sheet over
                // the whole app whenever it came back to the foreground. Never colour a window that
                // holds no page of ours, and undo the paint if an earlier pass left it.
                if window.backgroundColor == ink { window.backgroundColor = .clear }
                if window.rootViewController?.view.backgroundColor == ink {
                    window.rootViewController?.view.backgroundColor = .clear
                }
                continue
            }
            if let main, !pages.contains(where: { $0 === main }) {
                // A window that only holds helper pages (Tauri gives each webview window its own
                // UIWindow on iPhone). It must never paint over the app: clear, below, untouchable.
                window.backgroundColor = .clear
                window.rootViewController?.view.backgroundColor = .clear
                window.isOpaque = false
                window.isUserInteractionEnabled = false
                if window.windowLevel >= (main.window?.windowLevel ?? .normal) {
                    window.windowLevel = UIWindow.Level(rawValue: (main.window?.windowLevel ?? .normal).rawValue - 1)
                }
                for web in pages where web.url?.scheme == "limusicharness" {
                    web.autoresizingMask = []
                    web.frame = CGRect(x: 0, y: 0, width: 1, height: 1)
                }
                continue
            }
            window.overrideUserInterfaceStyle = .dark
            window.backgroundColor = ink
            window.rootViewController?.view.backgroundColor = ink
            for web in pages {
                if let main, web !== main {
                    // A helper page (the sign-in page keeps the size it was opened with). If the hidden
                    // cipher page was already stretched, put it back to a dot so it can't cover the app.
                    if web.url?.scheme == "limusicharness", web.bounds.width > 1 || web.bounds.height > 1 {
                        web.autoresizingMask = []
                        web.frame = CGRect(x: 0, y: 0, width: 1, height: 1)
                    }
                    continue
                }
                if main == nil, isHelperPage(web) { continue }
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

// The app's page lives at tauri://localhost; helper pages (cipher harness, sign-in) do not.
private func isHelperPage(_ web: WKWebView) -> Bool {
    guard let url = web.url else { return false } // not loaded yet: the app's page at startup
    return !(url.scheme == "tauri" && url.host == "localhost")
}

private func applyChromeSoon(_ triesLeft: Int) {
    if applyChrome() && triesLeft < 18 { return } // found it, and once more after the first load
    guard triesLeft > 0 else { return }
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { applyChromeSoon(triesLeft - 1) }
}

// MARK: iPhone WebKit recovery
// All state belongs to the main queue. The Rust hook uses Tauri's existing WKNavigationDelegate;
// never replace that delegate (it owns navigation, IPC and custom-protocol handling).
private weak var mainWeb: WKWebView?
private var lastGoodURL: URL?
private var checking = false
private var generation = 0
private var lastReload = Date.distantPast
private var misses = 0
private var seenAlive = false
private var readyAt = Date.distantFuture
private var wasBackgrounded = false
private var comingBack = false
private var terminationPending = false
private var installed = false

private func rememberURL(_ web: WKWebView) {
    if let url = web.url, url.scheme == "tauri", url.host == "localhost" {
        lastGoodURL = url
    }
}

private func mainPage() -> WKWebView? {
    if let web = mainWeb { return web }
    // The explicit registration normally wins. Never select a hidden cipher/auth webview.
    for scene in UIApplication.shared.connectedScenes {
        guard let ws = scene as? UIWindowScene else { continue }
        for window in ws.windows where window.isKeyWindow {
            if let web = webViews(in: window).first(where: {
                !$0.isHidden && $0.bounds.width > 100 && $0.bounds.height > 100
                    && $0.url?.scheme == "tauri" && $0.url?.host == "localhost"
            }) {
                mainWeb = web
                return web
            }
        }
    }
    return nil
}

@_cdecl("fof_chrome_register_main")
public func fof_chrome_register_main(_ pointer: UnsafeMutableRawPointer?) {
    guard let pointer else { return }
    // Tauri's with_webview closure runs on the UI thread. The weak reference does not own WebKit.
    let web = Unmanaged<WKWebView>.fromOpaque(pointer).takeUnretainedValue()
    mainWeb = web
    rememberURL(web)
}

@_cdecl("fof_chrome_web_process_terminated")
public func fof_chrome_web_process_terminated() {
    DispatchQueue.main.async {
        NSLog("[FofChrome] native WebContent termination callback")
        terminationPending = true
        if let web = mainPage() { recover(web, reason: "process-terminated") }
    }
}

private func recover(_ web: WKWebView, reason: String) {
    guard UIApplication.shared.applicationState == .active,
          Date().timeIntervalSince(lastReload) > 10 else { return }
    lastReload = Date()
    misses = 0
    terminationPending = false
    comingBack = false
    generation += 1
    checking = false
    rememberURL(web)
    // reload()/reloadFromOrigin() cannot restore a URL WebKit has discarded. Explicit navigation
    // also reinitializes Tauri's embedded frontend; only ever navigate to our own local origin.
    guard let url = lastGoodURL ?? URL(string: "tauri://localhost/") else { return }
    NSLog("[FofChrome] recovering: %@", reason)
    web.load(URLRequest(url: url))
    DispatchQueue.main.asyncAfter(deadline: .now() + 1) { _ = applyChrome() }
}

private func pageAlive(_ web: WKWebView, timeout: TimeInterval,
                       _ done: @escaping (_ alive: Bool, _ killed: Bool) -> Void) {
    var answered = false
    func finish(_ alive: Bool, _ killed: Bool) {
        guard !answered else { return }
        answered = true
        done(alive, killed)
    }
    web.evaluateJavaScript("document.querySelector('[data-phone-shell]') ? 1 : 0") { result, error in
        if let e = error as? WKError, e.code == .webContentProcessTerminated {
            finish(false, true); return
        }
        if error != nil { finish(false, false); return }
        finish((result as? Int ?? 0) == 1, false)
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + timeout) { finish(false, false) }
}

private func checkPages() {
    guard !checking, UIApplication.shared.applicationState == .active,
          let web = mainPage() else { return }
    if terminationPending {
        recover(web, reason: "pending-process-termination")
        return
    }
    guard comingBack || Date().timeIntervalSince(readyAt) > 10,
          Date().timeIntervalSince(lastReload) > 10 else { return }
    checking = true
    let epoch = generation
    let back = comingBack
    pageAlive(web, timeout: back ? 1.5 : 4) { alive, killed in
        guard epoch == generation else { return }
        checking = false
        guard UIApplication.shared.applicationState == .active else { return }
        if killed {
            terminationPending = true
            recover(web, reason: "heartbeat-process-terminated")
            return
        }
        if alive {
            seenAlive = true
            rememberURL(web)
            misses = 0
            comingBack = false
            if back {
                NSLog("[FofChrome] foreground: DOM alive; checking rendered surface")
                // Let WebKit submit its first foreground frame before sampling the actual surface.
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) {
                    lookAtScreen(web, epoch: epoch, triesLeft: 1)
                }
            }
        } else {
            // A first load that is only slow must be left to finish: reloading it starts it over,
            // and on a busy phone it then never gets there. A killed page is handled above.
            if !seenAlive, Date().timeIntervalSince(max(readyAt, lastReload)) < 45 { return }
            misses += back ? 2 : 1
            if misses >= 2 {
                recover(web, reason: back ? "foreground-DOM-missing-or-timeout" : "heartbeat-missed")
            }
        }
    }
}

// The DOM may be alive while the remote WebKit compositor is not presenting frames.
// Only sample on foreground, not every 2.5s: snapshots themselves consume graphics resources.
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
    web.setNeedsDisplay()
    web.scrollView.setNeedsLayout()
    web.layoutIfNeeded()
    web.evaluateJavaScript(
        "(()=>{const r=document.documentElement;const old=r.style.transform;r.style.transform='translateZ(0)';void r.offsetHeight;requestAnimationFrame(()=>{r.style.transform=old;window.dispatchEvent(new Event('resize'))});return 1})()"
    ) { _, _ in }
}

private func lookAtScreen(_ web: WKWebView, epoch: Int, triesLeft: Int) {
    guard epoch == generation, UIApplication.shared.applicationState == .active,
          web.window != nil, !web.isLoading, screenIsFlat(web) else { return }
    if triesLeft > 0 {
        NSLog("[FofChrome] DOM alive but surface flat; requesting repaint")
        nudge(web)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
            lookAtScreen(web, epoch: epoch, triesLeft: triesLeft - 1)
        }
    } else {
        recover(web, reason: "foreground-surface-flat-after-repaint")
    }
}

// One line per window and page, so the simulator log shows what is in front after coming back.
private func describeScreen() {
    let main = mainPage()
    for scene in UIApplication.shared.connectedScenes {
        guard let ws = scene as? UIWindowScene else { continue }
        for window in ws.windows {
            NSLog("[FofChrome] window level=%.0f key=%ld hidden=%ld alpha=%.2f frame=%@ bg=%@",
                  window.windowLevel.rawValue, window.isKeyWindow ? 1 : 0, window.isHidden ? 1 : 0,
                  window.alpha, NSCoder.string(for: window.frame), String(describing: window.backgroundColor))
            for web in webViews(in: window) {
                if web === main {
                    web.evaluateJavaScript("JSON.stringify({hiddenAttr:document.documentElement.hasAttribute('data-fof-ios-hidden'),docHidden:document.hidden,text:(document.body&&document.body.innerText||'').length,vis:document.visibilityState})") { r, e in
                        NSLog("[FofChrome]   main page state %@ %@", String(describing: r), String(describing: e))
                    }
                }
                NSLog("[FofChrome]   page main=%ld url=%@ frame=%@ hidden=%ld alpha=%.2f index=%ld/%ld",
                      web === main ? 1 : 0, web.url?.absoluteString ?? "nil", NSCoder.string(for: web.frame),
                      web.isHidden ? 1 : 0, web.alpha,
                      web.superview?.subviews.firstIndex(of: web) ?? -1, web.superview?.subviews.count ?? 0)
            }
        }
    }
}

@_cdecl("fof_app_ready")
public func fof_app_ready() {
    DispatchQueue.main.async {
        guard !installed else { return }
        installed = true
        _ = FofAudio.instance
        applyChromeSoon(20)
        readyAt = Date()
        NotificationCenter.default.addObserver(
            forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main
        ) { _ in
            wasBackgrounded = true
            generation += 1
            checking = false
            if let web = mainPage() { rememberURL(web) }
            NSLog("[FofChrome] background")
        }
        NotificationCenter.default.addObserver(
            forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: .main
        ) { _ in
            NSLog("[FofChrome] native memory warning")
        }
        NotificationCenter.default.addObserver(
            forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
        ) { _ in
            _ = applyChrome()
            guard wasBackgrounded || terminationPending else { return }
            wasBackgrounded = false
            generation += 1
            checking = false
            comingBack = true
            NSLog("[FofChrome] foreground")
            describeScreen()
            if let mainWindow = mainPage()?.window, !mainWindow.isKeyWindow { mainWindow.makeKeyAndVisible() }
            DispatchQueue.main.asyncAfter(deadline: .now() + 3) { describeScreen() }
            checkPages()
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { checkPages() }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 12) {
            Timer.scheduledTimer(withTimeInterval: 2.5, repeats: true) { _ in checkPages() }
        }
    }
}
