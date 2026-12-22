import Foundation
import WatchConnectivity
import WatchKit

/// Settings that belong to the watch only (not synced).
struct WatchSettings: Codable, Equatable {
    var tapHaptic = true
    var milestoneHaptic = true
    var crown = true          // Digital Crown counts (turning back = undo)
    var doubleTap = true      // Apple Watch double tap gesture counts (Series 9 / Ultra 2, watchOS 11)
    var ring: String? = nil     // counter ring: nil/"line" or "beads" (prayer beads)
    var keepOn = false        // keep the counter on screen while the wrist is down
    var theme: String? = nil  // nil = same as the phone, else a Themes id
}

/// Everything the watch keeps: the phone's last snapshot, the operations the
/// phone has not confirmed, and watch-only settings. Works fully offline.
@MainActor
final class WatchStore: NSObject, ObservableObject, WCSessionDelegate {
    static let shared = WatchStore()

    @Published private(set) var view: Snapshot
    /// The theme on screen: the watch's own choice, else the phone's.
    var theme: WatchTheme { Themes.resolve(phone: view.theme, choice: settings.theme) }
    @Published var settings: WatchSettings { didSet { save(settings, kSettings) } }
    @Published private(set) var pending = 0
    @Published private(set) var lastSync: Date?
    @Published var toast: String?
    /// Restart question: true = target just reached, false = asked by a long press.
    @Published var askRestart: Bool?

    private var base: Snapshot
    private var queue: OpQueue
    private var sealTimer: Timer?
    private let d = UserDefaults.standard
    private let kBase = "base", kOps = "ops", kSettings = "settings", kSync = "lastSync"

    override init() {
        let sys = Locale.current.language.languageCode?.identifier ?? "en"
        let lang = ["tr", "ar", "id", "hi", "zh"].contains(sys) ? sys : "en"
        base = WatchStore.load(Snapshot.self, "base") ?? Snapshot.defaults(lang: lang)
        queue = OpQueue(sealed: WatchStore.load([Op].self, "ops") ?? [])
        settings = WatchStore.load(WatchSettings.self, "settings") ?? WatchSettings()
        lastSync = UserDefaults.standard.object(forKey: "lastSync") as? Date
        view = base
        super.init()
        refresh()
        if WCSession.isSupported() { WCSession.default.delegate = self; WCSession.default.activate() }
    }

    var active: Zikir? { view.active }

    // MARK: counting

    func add(_ n: Int) {
        guard let before = view.active else { return }
        queue.add(before.id, n)
        let after = Engine.view(base, queue.all).zikirs.first { $0.id == before.id }
        persist(); refresh()
        haptic(Engine.feedback(before, after, base.milestones))
        sealTimer?.invalidate()
        sealTimer = Timer.scheduledTimer(withTimeInterval: 1.5, repeats: false) { [weak self] _ in
            Task { @MainActor in self?.sealAndSend() }
        }
    }

    func reset() { if let id = active?.id { push(.reset, id) } }
    func setTarget(_ t: Int) { if let id = active?.id { push(.setTarget, id, target: t) } }
    func select(_ id: String) { push(.select, id) }
    func create(_ name: String, target: Int) { push(.create, String(Int64(Date().timeIntervalSince1970 * 1000)), target: target, name: name) }

    func next(_ step: Int) {
        let zs = view.zikirs
        guard !zs.isEmpty else { return }
        let i = zs.firstIndex { $0.id == active?.id } ?? 0
        select(zs[((i + step) % zs.count + zs.count) % zs.count].id)
    }

    private func push(_ kind: OpKind, _ id: String, target: Int = 0, name: String = "") {
        sealTimer?.invalidate()
        queue.push(kind, id, target: target, name: name)
        persist(); refresh(); send()
    }

    func sealAndSend() { sealTimer?.invalidate(); queue.seal(); persist(); send() }

    private func refresh() { view = Engine.view(base, queue.all); pending = queue.all.count }
    private func persist() { save(queue.all, kOps) }

    func say(_ s: String) { toast = s }

    private func haptic(_ f: Feedback) {
        let dev = WKInterfaceDevice.current()
        switch f {
        case .tap: if settings.tapHaptic { dev.play(.click) }
        case .milestone: if settings.milestoneHaptic { dev.play(.directionUp) }
        case .targetReached: if settings.milestoneHaptic || settings.tapHaptic { dev.play(.success) }; askRestart = true
        case .alreadyAtTarget: if settings.tapHaptic { dev.play(.failure) }; say(T.s(view.lang, "done") + " ✓")
        case .none: break
        }
    }

    // MARK: sync

    private func opsJSON() -> String {
        let data = (try? JSONEncoder().encode(queue.sealed)) ?? Data("[]".utf8)
        return String(data: data, encoding: .utf8) ?? "[]"
    }

    func send() {
        guard WCSession.isSupported(), WCSession.default.activationState == .activated else { return }
        let s = WCSession.default
        let json = opsJSON()
        try? s.updateApplicationContext(["ops": json]) // delivered whenever the phone app next runs
        if s.isReachable, !queue.sealed.isEmpty {        // and right away if the phone is near
            s.sendMessage(["ops": json], replyHandler: { reply in
                if let st = reply["state"] as? String { Task { @MainActor in self.onState(st) } }
            }, errorHandler: nil)
        }
    }

    private struct Wire: Decodable {
        struct Z: Decodable {
            let id: AnyID; let name: String?; let target: Int?; let count: Int?; let pinned: Bool?; let today: Int?; let week: Int?
        }
        struct S: Decodable {
            let activeId: AnyID?; let zikirs: [Z]?; let lang: String?; let dark: Bool?; let accent: String?; let theme: String?; let haptic: Bool?
            let milestones: [String: Bool]?
        }
        let rev: Double?; let snapshot: S; let acked: [String]?
    }

    /// Ids arrive as numbers from the phone (and as strings for watch-made dhikrs).
    struct AnyID: Decodable {
        let value: String
        init(from decoder: Decoder) throws {
            let c = try decoder.singleValueContainer()
            if let i = try? c.decode(Int64.self) { value = String(i) }
            else if let dbl = try? c.decode(Double.self) { value = String(Int64(dbl)) }
            else { value = try c.decode(String.self) }
        }
    }

    func onState(_ json: String) {
        guard let w = try? JSONDecoder().decode(Wire.self, from: Data(json.utf8)) else { return }
        let s = w.snapshot
        let ms = s.milestones.map { Set($0.filter { $0.value }.compactMap { Int($0.key) }) } ?? Snapshot.defaults().milestones
        base = Snapshot(
            activeId: s.activeId?.value,
            zikirs: (s.zikirs ?? []).map { Zikir(id: $0.id.value, name: $0.name ?? "", target: $0.target ?? 0, count: $0.count ?? 0,
                                                 pinned: $0.pinned ?? false, today: $0.today ?? 0, week: $0.week ?? 0) },
            lang: s.lang ?? "tr", dark: s.dark ?? true, accent: s.accent ?? "", theme: s.theme, haptic: s.haptic ?? true,
            milestones: ms, rev: w.rev ?? 0)
        let before = queue.sealed.count
        queue.ack(w.acked ?? [])
        lastSync = Date()
        d.set(lastSync, forKey: kSync)
        save(base, kBase); persist(); refresh()
        if queue.sealed.count != before { try? WCSession.default.updateApplicationContext(["ops": opsJSON()]) }
    }

    // MARK: WCSessionDelegate

    nonisolated func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        let ctx = session.receivedApplicationContext["state"] as? String
        Task { @MainActor in
            if let ctx = ctx { self.onState(ctx) }
            self.send()
        }
    }

    nonisolated func session(_ session: WCSession, didReceiveApplicationContext ctx: [String: Any]) {
        guard let st = ctx["state"] as? String else { return }
        Task { @MainActor in self.onState(st) }
    }

    nonisolated func sessionReachabilityDidChange(_ session: WCSession) {
        Task { @MainActor in self.send() }
    }

    // MARK: storage

    private func save<V: Encodable>(_ v: V, _ key: String) {
        if let data = try? JSONEncoder().encode(v) { d.set(data, forKey: key) }
    }

    private static func load<V: Decodable>(_ t: V.Type, _ key: String) -> V? {
        guard let data = UserDefaults.standard.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(t, from: data)
    }
}
