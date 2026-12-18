import Foundation
import Capacitor
import WatchConnectivity

/// Phone side of the Apple Watch sync (protocol: docs/watch.md, web side: sync.js).
///
///  watch -> phone  ["ops": "[op, ...]"]          the watch's whole unacked queue
///                  (application context, plus sendMessage when reachable)
///  phone -> watch  ["state": "{v,rev,snapshot,acked}"]  (application context)
///
/// The web app owns the real data. While it is not running, ops are kept in
/// UserDefaults, applied to the last snapshot so the watch sees the right
/// numbers at once, and acknowledged. The web app takes them on start.
final class WatchSync: NSObject, WCSessionDelegate {
    static let shared = WatchSync()

    private let defaults = UserDefaults.standard
    private let kPending = "zikirci.watch.pending"
    private let kAcked = "zikirci.watch.acked"
    private let kState = "zikirci.watch.state"
    private let lock = NSLock()

    /// Set by the plugin while the web app is alive.
    var onPending: (() -> Void)?

    func activate() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    // MARK: web app -> watch

    func pushState(_ json: String) {
        defaults.set(json, forKey: kState)
        send(json)
    }

    private func send(_ json: String) {
        guard WCSession.isSupported() else { return }
        let s = WCSession.default
        guard s.activationState == .activated, s.isPaired, s.isWatchAppInstalled else { return }
        try? s.updateApplicationContext(["state": json])
    }

    func takePending() -> String? {
        lock.lock(); defer { lock.unlock() }
        let s = defaults.string(forKey: kPending)
        defaults.removeObject(forKey: kPending)
        return s
    }

    // MARK: watch -> phone

    /// Store new ops, answer with a state that already counts them. Returns that state.
    @discardableResult
    func receive(opsJSON: String) -> String? {
        lock.lock()
        guard let data = opsJSON.data(using: .utf8),
              let incoming = (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] else { lock.unlock(); return nil }
        var acked = defaults.stringArray(forKey: kAcked) ?? []
        var ackedSet = Set(acked)
        var pending = (defaults.string(forKey: kPending).flatMap { $0.data(using: .utf8) }
            .flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [[String: Any]]) ?? []
        var have = Set(pending.compactMap { $0["id"] as? String })
        var fresh: [[String: Any]] = []
        for op in incoming {
            guard let id = op["id"] as? String, !id.isEmpty else { continue }
            if !have.contains(id) && !ackedSet.contains(id) { pending.append(op); have.insert(id); fresh.append(op) }
            if !ackedSet.contains(id) { acked.append(id); ackedSet.insert(id) }
        }
        if acked.count > 400 { acked.removeFirst(acked.count - 400) }
        defaults.set(acked, forKey: kAcked)
        if let d = try? JSONSerialization.data(withJSONObject: pending) { defaults.set(String(data: d, encoding: .utf8), forKey: kPending) }
        lock.unlock()

        if let cb = onPending { DispatchQueue.main.async(execute: cb) }

        // Answer from the cached snapshot (the web app will send the real one when it runs).
        guard let stateJSON = defaults.string(forKey: kState), let sd = stateJSON.data(using: .utf8),
              var msg = (try? JSONSerialization.jsonObject(with: sd)) as? [String: Any],
              var snap = msg["snapshot"] as? [String: Any] else { return nil }
        for op in fresh.sorted(by: { ($0["t"] as? Double ?? 0) < ($1["t"] as? Double ?? 0) }) { WatchSync.apply(op, to: &snap) }
        msg["snapshot"] = snap
        msg["rev"] = Date().timeIntervalSince1970 * 1000
        msg["acked"] = Array(acked.suffix(200))
        guard let out = try? JSONSerialization.data(withJSONObject: msg), let s = String(data: out, encoding: .utf8) else { return nil }
        pushState(s) // answer now; a running web app sends its own fuller snapshot right after
        return s
    }

    /// Same rules as sync.js applyTo(), on the snapshot only.
    static func apply(_ op: [String: Any], to snap: inout [String: Any]) {
        guard var zs = snap["zikirs"] as? [[String: Any]] else { return }
        let zid = "\(op["zikirId"] ?? "")"
        let idx = zs.firstIndex { "\($0["id"] ?? "")" == zid }
        func int(_ v: Any?) -> Int { (v as? NSNumber)?.intValue ?? 0 }
        switch op["kind"] as? String ?? "" {
        case "add":
            guard let i = idx else { break }
            let n = int(op["n"]), count = int(zs[i]["count"]), target = int(zs[i]["target"])
            if n > 0 {
                let k = target > 0 ? min(n, max(0, target - count)) : n
                zs[i]["count"] = count + k
                zs[i]["today"] = int(zs[i]["today"]) + k
                zs[i]["week"] = int(zs[i]["week"]) + k
            } else if n < 0 { zs[i]["count"] = max(0, count + n) }
        case "reset": if let i = idx { zs[i]["count"] = 0 }
        case "setTarget": if let i = idx { zs[i]["target"] = max(0, int(op["target"])) }
        case "select": if let i = idx { snap["activeId"] = zs[i]["id"] }
        case "create":
            let name = op["name"] as? String ?? ""
            if idx == nil && !name.isEmpty {
                let id: Any = Int64(zid) ?? zid
                zs.append(["id": id, "name": String(name.prefix(60)), "target": max(0, int(op["target"])), "count": 0, "pinned": false, "today": 0, "week": 0])
                snap["activeId"] = id
            }
        default: break
        }
        snap["zikirs"] = zs
    }

    // MARK: WCSessionDelegate

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        if activationState == .activated, let s = defaults.string(forKey: kState) { send(s) }
        if let ops = session.receivedApplicationContext["ops"] as? String { receive(opsJSON: ops) }
    }
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { WCSession.default.activate() }

    func session(_ session: WCSession, didReceiveApplicationContext ctx: [String: Any]) {
        if let ops = ctx["ops"] as? String { receive(opsJSON: ops) }
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        if let ops = message["ops"] as? String, let state = receive(opsJSON: ops) { replyHandler(["state": state]) }
        else { replyHandler([:]) }
    }
}

/// JS: Capacitor.Plugins.ZikirWatch (used by assets/app/sync.js on iOS).
@objc(ZikirWatchPlugin)
public class ZikirWatchPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ZikirWatchPlugin"
    public let jsName = "ZikirWatch"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pushState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takePending", returnType: CAPPluginReturnPromise),
    ]

    override public func load() {
        WatchSync.shared.onPending = { [weak self] in self?.notifyListeners("ops", data: [:]) }
    }

    deinit { WatchSync.shared.onPending = nil }

    @objc func pushState(_ call: CAPPluginCall) {
        if let json = call.getString("json") { WatchSync.shared.pushState(json) }
        call.resolve()
    }

    @objc func takePending(_ call: CAPPluginCall) {
        if let s = WatchSync.shared.takePending() { call.resolve(["json": s]) } else { call.resolve([:]) }
    }
}
