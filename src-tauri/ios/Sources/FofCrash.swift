import Foundation
import MetricKit

// Crash and freeze reports from iOS itself (MetricKit). iOS hands them to the app on a later launch;
// each one is written as JSON to the folder Rust passes in (crashreport.rs), which turns it into a
// problem report for the hourly check. Nothing here reads songs, accounts or links.
final class FofCrashWatch: NSObject, MXMetricManagerSubscriber {
    static let shared = FofCrashWatch()
    private var dir: URL?
    private var started = false

    func start(dir: URL) {
        self.dir = dir
        guard !started else { return }
        started = true
        MXMetricManager.shared.add(self)
    }

    func didReceive(_ payloads: [MXDiagnosticPayload]) {
        guard let dir else { return }
        let stamp = Int(Date().timeIntervalSince1970 * 1000)
        var n = 0
        for p in payloads {
            for c in p.crashDiagnostics ?? [] where n < 8 {
                try? c.jsonRepresentation().write(to: dir.appendingPathComponent("metrickit-crash-\(stamp)-\(n).json"))
                n += 1
            }
            for h in p.hangDiagnostics ?? [] where n < 8 {
                try? h.jsonRepresentation().write(to: dir.appendingPathComponent("metrickit-hang-\(stamp)-\(n).json"))
                n += 1
            }
        }
        NSLog("FofCrash: %d report(s) from iOS", n)
    }
}

@_cdecl("fof_crash_watch")
public func fofCrashWatch(_ dir: UnsafePointer<CChar>) {
    let url = URL(fileURLWithPath: String(cString: dir), isDirectory: true)
    DispatchQueue.main.async { FofCrashWatch.shared.start(dir: url) }
}
