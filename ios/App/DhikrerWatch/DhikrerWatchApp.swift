import SwiftUI
import WatchKit

/// Apple Watch app. The first page is only the counter (tap anywhere = +1,
/// Digital Crown and the double tap gesture count too); the dhikr list,
/// statistics and settings are on the pages to the right.
@main
struct DhikrerWatchApp: App {
    @StateObject private var store = WatchStore.shared
    var body: some Scene {
        WindowGroup { ContentView().environmentObject(store).environment(\.layoutDirection, store.view.lang == "ar" ? .rightToLeft : .leftToRight) }
    }
}

struct ContentView: View {
    @EnvironmentObject var store: WatchStore
    @Environment(\.scenePhase) private var phase
    @State private var page = 0
    @State private var editTarget = false

    var body: some View {
        TabView(selection: $page) {
            CounterPage(onVoice: run).tag(0)
            ListPage(editTarget: $editTarget, onVoice: run, toCounter: { page = 0 }).tag(1)
            StatsPage().tag(2)
            SettingsPage().tag(3)
        }
        .tabViewStyle(.page)
        .sheet(isPresented: $editTarget) { TargetEditor().environmentObject(store) }
        .overlay(alignment: .bottom) {
            if let t = store.toast {
                Text(t).font(.footnote).padding(.horizontal, 10).padding(.vertical, 4)
                    .background(store.theme.surfaceColor.opacity(0.95), in: Capsule())
                    .task { try? await Task.sleep(nanoseconds: 2_200_000_000); store.toast = nil }
            }
        }
        .onChange(of: phase) { p in if p != .active { store.sealAndSend() } }
        .scrollContentBackground(.hidden)
        .background(store.theme.bgColor.ignoresSafeArea())
        .tint(store.theme.accentColor)
        .environment(\.colorScheme, store.theme.scheme)
    }

    /// Run a dictated command.
    func run(_ text: String) {
        let v = store.view, lang = v.lang
        switch VoiceCommands.parse(text, v.zikirs) {
        case .add(let n): store.add(n)
        case .undo(let n): store.add(-n)
        case .reset: store.reset(); store.say(T.s(lang, "reset") + " ✓")
        case .target(let n): store.setTarget(n); store.say(T.s(lang, "target") + ": \(n)")
        case .new(let name, let target):
            let nm = name.isEmpty ? ((Snapshot.dhikr[lang] ?? "Dhikr") + " ") + "\(v.zikirs.count + 1)" : name
            store.create(nm, target: target); page = 0
            store.say("\(nm) · " + (target > 0 ? "\(target)" : T.s(lang, "free")))
        case .select(let id): store.select(id); page = 0
        case .next: store.next(1)
        case .prev: store.next(-1)
        case .page(let p): page = p
        case .status: if let z = store.active { store.say("\(z.name): \(z.count)" + (z.target > 0 ? " / \(z.target)" : "")) }
        case .unknown: store.say(T.s(lang, "notUnderstood") + ": " + text)
        }
    }
}

// MARK: - Counter

struct CounterPage: View {
    @EnvironmentObject var store: WatchStore
    let onVoice: (String) -> Void
    @State private var crown = 0.0
    @State private var lastCrown = 0.0
    @StateObject private var keepOn = KeepOn()

    var body: some View {
        let z = store.active, lang = store.view.lang
        let th = store.theme, accent = th.accentColor
        let progress = (z.map { $0.target > 0 ? min(1, Double($0.count) / Double($0.target)) : 0 }) ?? 0
        Button { store.add(1) } label: {
            ZStack {
                Circle().stroke(accent.opacity(0.18), lineWidth: 6)
                Circle().trim(from: 0, to: progress).stroke(accent, style: StrokeStyle(lineWidth: 6, lineCap: .round))
                    .rotationEffect(.degrees(-90)).animation(.easeOut(duration: 0.2), value: progress)
                VStack(spacing: 0) {
                    Text(z?.name ?? "").font(.footnote).foregroundStyle(.secondary).lineLimit(1).padding(.horizontal, 22)
                    // the phone's counter button: theme accent, theme shape (circle / soft / square)
                    Text("\(z?.count ?? 0)").font(.system(size: 40, weight: .medium, design: .rounded)).monospacedDigit()
                        .minimumScaleFactor(0.4).lineLimit(1).foregroundStyle(.white).padding(10)
                        .frame(width: 96, height: 96).background(accent, in: th.buttonShape).padding(.vertical, 3)
                    Text(z.map { $0.target > 0 ? "/ \($0.target)" : T.s(lang, "free") } ?? "").font(.footnote).foregroundStyle(.secondary)
                }
            }
            .padding(4)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .modifier(DoubleTapCounts(on: store.settings.doubleTap))
        .focusable(store.settings.crown)
        .digitalCrownRotation($crown, from: -1_000_000, through: 1_000_000, by: 1, sensitivity: .low,
                              isContinuous: true, isHapticFeedbackEnabled: false)
        .onChange(of: crown) { c in
            guard store.settings.crown else { lastCrown = c; return }
            let step = Int(c.rounded()) - Int(lastCrown.rounded())
            if step != 0 { store.add(step); lastCrown = c } // turning back = undo
        }
        .overlay(alignment: .bottom) {
            if store.settings.showControls {
                HStack(spacing: 8) {
                    Button("−1") { store.add(-1) }.frame(width: 44)
                    TextFieldLink(prompt: Text(T.s(lang, "say"))) { Image(systemName: "mic.fill") } onSubmit: { onVoice($0) }
                        .frame(width: 44)
                }
                .buttonStyle(.bordered).controlSize(.mini).offset(y: 8)
            }
        }
        .onAppear { keepOn.set(store.settings.keepOn) }
        .onDisappear { keepOn.set(false) }
        .onChange(of: store.settings.keepOn) { keepOn.set($0) }
    }
}

/// Double tap (Apple Watch Series 9 / Ultra 2 and later, watchOS 11) presses the counter.
struct DoubleTapCounts: ViewModifier {
    let on: Bool
    func body(content: Content) -> some View {
        if on, #available(watchOS 11.0, *) { content.handGestureShortcut(.primaryAction) } else { content }
    }
}

/// Keeps the app in front while counting (mindfulness runtime session, up to 1 hour).
/// Needs WKBackgroundModes = mindfulness in the watch target's Info.plist (docs/watch.md).
@MainActor
final class KeepOn: NSObject, ObservableObject, WKExtendedRuntimeSessionDelegate {
    private var session: WKExtendedRuntimeSession?
    func set(_ on: Bool) {
        if on, session == nil {
            let s = WKExtendedRuntimeSession(); s.delegate = self; s.start(); session = s
        } else if !on, let s = session {
            s.invalidate(); session = nil
        }
    }
    nonisolated func extendedRuntimeSession(_ s: WKExtendedRuntimeSession, didInvalidateWith reason: WKExtendedRuntimeSessionInvalidationReason, error: Error?) {
        Task { @MainActor in self.session = nil }
    }
    nonisolated func extendedRuntimeSessionDidStart(_ s: WKExtendedRuntimeSession) {}
    nonisolated func extendedRuntimeSessionWillExpire(_ s: WKExtendedRuntimeSession) {}
}

// MARK: - List

struct ListPage: View {
    @EnvironmentObject var store: WatchStore
    @Binding var editTarget: Bool
    let onVoice: (String) -> Void
    let toCounter: () -> Void
    @State private var sureReset = false

    var body: some View {
        let lang = store.view.lang, accent = store.theme.accentColor
        List {
            Section {
                Button { editTarget = true } label: {
                    VStack(alignment: .leading) {
                        Text(T.s(lang, "target") + ": " + ((store.active?.target ?? 0) > 0 ? "\(store.active!.target)" : T.s(lang, "free")))
                        Text(store.active?.name ?? "").font(.footnote).foregroundStyle(.secondary).lineLimit(1)
                    }
                }
                HStack {
                    Button(T.s(lang, "undo")) { store.add(-1) }
                    Button(sureReset ? T.s(lang, "resetSure") : T.s(lang, "reset")) {
                        if sureReset { store.reset(); sureReset = false } else { sureReset = true }
                    }
                    .foregroundStyle(sureReset ? .red : .primary)
                }
                .buttonStyle(.bordered)
            }
            Section(T.s(lang, "dhikrs")) {
                ForEach(store.view.zikirs.sorted { $0.pinned && !$1.pinned }) { z in
                    Button { store.select(z.id); toCounter() } label: {
                        HStack {
                            Text(z.name).lineLimit(1)
                            Spacer()
                            Text("\(z.count)" + (z.target > 0 ? "/\(z.target)" : "")).font(.footnote).foregroundStyle(.secondary)
                        }
                    }
                    .listRowBackground(z.id == store.active?.id ? accent.opacity(0.35) : nil)
                }
            }
            Section {
                TextFieldLink(prompt: Text(T.s(lang, "newName"))) { Label(T.s(lang, "new"), systemImage: "plus") } onSubmit: { name in
                    let n = name.trimmingCharacters(in: .whitespaces)
                    guard !n.isEmpty else { return }
                    store.create(n, target: 0); editTarget = true
                }
                TextFieldLink(prompt: Text(T.s(lang, "say"))) { Label(T.s(lang, "voice"), systemImage: "mic") } onSubmit: { onVoice($0) }
            }
        }
    }
}

struct TargetEditor: View {
    @EnvironmentObject var store: WatchStore
    @Environment(\.dismiss) private var dismiss
    @State private var target = 0

    var body: some View {
        let lang = store.view.lang
        ScrollView {
            VStack(spacing: 6) {
                Text(store.active?.name ?? "").font(.footnote).foregroundStyle(.secondary).lineLimit(1)
                Stepper(value: $target, in: 0...100_000, step: 1) {
                    Text(target > 0 ? "\(target)" : T.s(lang, "free")).font(.title2)
                }
                HStack {
                    ForEach([33, 99, 100, 1000], id: \.self) { p in
                        Button("\(p)") { target = p }.buttonStyle(.bordered).controlSize(.mini)
                    }
                }
                Button(T.s(lang, "free")) { target = 0 }.controlSize(.mini)
                Button("✓") { store.setTarget(target); dismiss() }.tint(store.theme.accentColor)
            }
        }
        .onAppear { target = store.active?.target ?? 0 }
    }
}

// MARK: - Stats

struct StatsPage: View {
    @EnvironmentObject var store: WatchStore
    var body: some View {
        let lang = store.view.lang, zs = store.view.zikirs
        List {
            HStack {
                stat(T.s(lang, "today"), zs.reduce(0) { $0 + $1.today })
                Spacer()
                stat(T.s(lang, "week"), zs.reduce(0) { $0 + $1.week })
            }
            ForEach(zs.filter { $0.week > 0 || $0.count > 0 }.sorted { $0.week > $1.week }) { z in
                HStack { Text(z.name).lineLimit(1); Spacer(); Text("\(z.today) · \(z.week)").foregroundStyle(.secondary) }.font(.footnote)
            }
            Text(syncLine(lang)).font(.caption2).foregroundStyle(.secondary)
        }
        .navigationTitle(T.s(lang, "stats"))
    }

    func stat(_ label: String, _ n: Int) -> some View {
        VStack { Text("\(n)").font(.title3); Text(label).font(.caption2).foregroundStyle(.secondary) }
    }

    func syncLine(_ lang: String) -> String {
        let base = store.lastSync.map { T.s(lang, "synced") + " " + $0.formatted(date: .omitted, time: .shortened) } ?? T.s(lang, "never")
        return store.pending > 0 ? base + "\n\(store.pending) " + T.s(lang, "pending") : base
    }
}

// MARK: - Settings

struct SettingsPage: View {
    @EnvironmentObject var store: WatchStore
    var body: some View {
        let lang = store.view.lang
        let th = store.theme
        List {
            Button { store.settings.theme = Themes.next(store.settings.theme) } label: {
                HStack {
                    ZStack {
                        Circle().fill(th.bgColor).overlay(Circle().stroke(th.muted.opacity(0.4)))
                        th.buttonShape.fill(th.accentColor).frame(width: 12, height: 12)
                    }.frame(width: 24, height: 24)
                    VStack(alignment: .leading) {
                        Text(T.s(lang, "theme"))
                        Text(store.settings.theme == nil ? T.s(lang, "followPhone") + " · " + Themes.name(th.id, lang) : Themes.name(th.id, lang))
                            .font(.footnote).foregroundStyle(th.accentColor).lineLimit(1)
                    }
                }
            }
            Toggle(T.s(lang, "tapHaptic"), isOn: $store.settings.tapHaptic)
            Toggle(T.s(lang, "milestoneHaptic"), isOn: $store.settings.milestoneHaptic)
            Toggle(T.s(lang, "crown"), isOn: $store.settings.crown)
            Toggle(T.s(lang, "doubleTap"), isOn: $store.settings.doubleTap)
            Toggle(T.s(lang, "showControls"), isOn: $store.settings.showControls)
            Toggle(T.s(lang, "keepOnWatch"), isOn: $store.settings.keepOn)
            Button(T.s(lang, "syncNow")) { store.sealAndSend() }
        }
        .navigationTitle(T.s(lang, "settings"))
    }
}

extension Color {
    /// Accent from the phone ("#rrggbb", "#rgb" or "rgb(r, g, b)"); gold when unknown.
    init(hex: String) {
        let t = hex.trimmingCharacters(in: .whitespaces)
        var rgb: (Double, Double, Double)? = nil
        if t.hasPrefix("#") {
            var h = String(t.dropFirst())
            if h.count == 3 { h = h.map { "\($0)\($0)" }.joined() }
            if h.count == 6, let v = Int(h, radix: 16) { rgb = (Double((v >> 16) & 255), Double((v >> 8) & 255), Double(v & 255)) }
        } else if t.hasPrefix("rgb") {
            let nums = t.split(whereSeparator: { !$0.isNumber && $0 != "." }).compactMap { Double($0) }
            if nums.count >= 3 { rgb = (nums[0], nums[1], nums[2]) }
        }
        let (r, g, b) = rgb ?? (212, 162, 76)
        self.init(red: r / 255, green: g / 255, blue: b / 255)
    }
}
