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

// MARK: iPhone WebKit recovery
// All state belongs to the main queue. The Rust hook uses Tauri's existing WKNavigationDelegate;
// never replace that delegate (it owns navigation, IPC and custom-protocol handling).
private weak var mainWeb: WKWebView?
private var lastGoodURL: URL?
private var checking = false
private var generation = 0
private var lastReload = Date.distantPast
private var misses = 0
private var readyAt = Date.distantFuture
private var wasBackgrounded = false
private var comingBack = false
private var terminationPending = false
private var installed = false
private var diagnosticLines: [String] = UserDefaults.standard.stringArray(forKey: "fof.resume.diagnostics") ?? []
private weak var diagnosticButton: UIButton?

private func trace(_ message: String) {
    let line = "\(Date()): \(message)"
    NSLog("[FofChrome] %@", line)
    diagnosticLines.append(line)
    diagnosticLines = Array(diagnosticLines.suffix(100))
    UserDefaults.standard.set(diagnosticLines, forKey: "fof.resume.diagnostics")
}

private final class ResumeDiagnostics: NSObject {
    static let shared = ResumeDiagnostics()
    @objc func show() {
        guard let root = diagnosticButton?.window?.rootViewController else { return }
        var presenter = root
        while let next = presenter.presentedViewController { presenter = next }
        let report = diagnosticLines.joined(separator: "\n")
        let alert = UIAlertController(title: "FOF Resume Diagnostics", message: diagnosticLines.suffix(8).joined(separator: "\n"), preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Copy full report", style: .default) { _ in UIPasteboard.general.string = report })
        alert.addAction(UIAlertAction(title: "Reload interface", style: .default) { _ in
            if let web = mainPage() {
                lastReload = .distantPast
                recover(web, reason: "manual-diagnostic-reload")
            }
        })
        alert.addAction(UIAlertAction(title: "Close", style: .cancel))
        presenter.present(alert, animated: true)
    }
}

private func installDiagnosticButton() {
    guard let window = mainPage()?.window else { return }
    if let button = diagnosticButton, button.superview === window {
        window.bringSubviewToFront(button)
        return
    }
    let button = UIButton(type: .system)
    button.setTitle("DBG", for: .normal)
    button.setTitleColor(.white, for: .normal)
    button.backgroundColor = UIColor(white: 0.2, alpha: 0.95)
    button.layer.cornerRadius = 8
    button.translatesAutoresizingMaskIntoConstraints = false
    button.addTarget(ResumeDiagnostics.shared, action: #selector(ResumeDiagnostics.show), for: .touchUpInside)
    window.addSubview(button)
    NSLayoutConstraint.activate([
        button.trailingAnchor.constraint(equalTo: window.safeAreaLayoutGuide.trailingAnchor, constant: -8),
        button.topAnchor.constraint(equalTo: window.safeAreaLayoutGuide.topAnchor, constant: 8),
        button.widthAnchor.constraint(equalToConstant: 48),
        button.heightAnchor.constraint(equalToConstant: 36)
    ])
    diagnosticButton = button
}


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
        trace("WebContent terminated")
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
    trace("recovering: " + reason)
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
        if let error { trace("JS error: " + error.localizedDescription); finish(false, false); return }
        trace("DOM probe: \(String(describing: result))")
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
    guard drawn else { trace("surface capture failed"); return false } // no picture to judge by: leave it to the heartbeat
    var lo = 255, hi = 0
    for i in stride(from: 0, to: px.count, by: 4) {
        let v = Int(max(px[i], px[i + 1], px[i + 2]))
        lo = min(lo, v)
        hi = max(hi, v)
    }
    trace("surface range: \(lo)...\(hi)")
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

@_cdecl("fof_app_ready")
public func fof_app_ready() {
    DispatchQueue.main.async {
        guard !installed else { return }
        installed = true
        _ = FofAudio.instance
        applyChromeSoon(20)
        readyAt = Date()
        trace("diagnostic startup")
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { installDiagnosticButton() }
        NotificationCenter.default.addObserver(
            forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main
        ) { _ in
            wasBackgrounded = true
            generation += 1
            checking = false
            if let web = mainPage() { rememberURL(web) }
            trace("background")
        }
        NotificationCenter.default.addObserver(
            forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: .main
        ) { _ in
            trace("memory warning")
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
            trace("foreground")
            installDiagnosticButton()
            checkPages()
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { checkPages() }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 12) {
            Timer.scheduledTimer(withTimeInterval: 2.5, repeats: true) { _ in checkPages() }
        }
    }
}
