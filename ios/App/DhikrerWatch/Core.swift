import Foundation

// Watch-side sync model (protocol: docs/watch.md). Same rules as the Wear OS
// app's core/Engine.kt and core/VoiceCommands.kt; keep the three in step.
//
// What the watch shows = the phone's last snapshot + every local operation the
// phone has not acknowledged yet. Operations have unique ids and the phone
// applies each id once, so offline counting simply adds up when they meet.

struct Zikir: Codable, Equatable, Identifiable {
    var id: String
    var name: String
    var target: Int
    var count: Int
    var pinned = false
    var today = 0
    var week = 0
}

struct Snapshot: Codable, Equatable {
    var activeId: String?
    var zikirs: [Zikir]
    var lang = "tr"
    var dark = true
    var accent = ""
    var theme: String? = nil   // the phone's theme id (Themes.swift)
    var haptic = true
    var milestones: Set<Int> = [33, 66, 99, 100, 999, 1000]
    var rev: Double = 0

    var active: Zikir? { zikirs.first { $0.id == activeId } ?? zikirs.first }

    /// Same ids and names as the phone's first-run list.
    static let dhikr = ["tr": "Zikir", "en": "Dhikr", "ar": "ذكر", "id": "Zikir", "hi": "ज़िक्र", "zh": "赞念"]
    static func defaults(lang: String = "tr") -> Snapshot {
        Snapshot(activeId: "100", zikirs: [
            Zikir(id: "100", name: Snapshot.dhikr[lang] ?? "Dhikr", target: 99, count: 0, pinned: true),
            Zikir(id: "1", name: "Sübhanallah", target: 33, count: 0),
            Zikir(id: "2", name: "Elhamdülillah", target: 33, count: 0),
            Zikir(id: "3", name: "Allahu Ekber", target: 0, count: 0),
            Zikir(id: "4", name: "La ilahe illallah", target: 100, count: 0),
            Zikir(id: "5", name: "Estağfirullah", target: 2000, count: 0),
        ], lang: lang)
    }
}

enum OpKind: String, Codable { case add, reset, setTarget, select, create }

struct Op: Codable, Equatable {
    var id: String
    var t: Double
    var kind: OpKind
    var zikirId: String
    var n: Int = 0
    var target: Int = 0
    var name: String = ""
}

enum Feedback: Equatable { case none, tap, milestone(Int), targetReached, alreadyAtTarget }

enum Engine {
    static func apply(_ s: Snapshot, _ op: Op) -> Snapshot {
        var s = s
        let i = s.zikirs.firstIndex { $0.id == op.zikirId }
        switch op.kind {
        case .add:
            guard let i = i else { break }
            var z = s.zikirs[i]
            if op.n > 0 {
                let k = z.target > 0 ? min(op.n, max(0, z.target - z.count)) : op.n
                z.count += k; z.today += k; z.week += k
            } else { z.count = max(0, z.count + op.n) }
            s.zikirs[i] = z
        case .reset: if let i = i { s.zikirs[i].count = 0 }
        case .setTarget: if let i = i { s.zikirs[i].target = max(0, op.target) }
        case .select: if i != nil { s.activeId = op.zikirId }
        case .create:
            if i == nil && !op.name.trimmingCharacters(in: .whitespaces).isEmpty {
                s.zikirs.append(Zikir(id: op.zikirId, name: String(op.name.prefix(60)), target: max(0, op.target), count: 0))
                s.activeId = op.zikirId
            }
        }
        return s
    }

    static func view(_ base: Snapshot, _ pending: [Op]) -> Snapshot {
        pending.sorted { $0.t < $1.t }.reduce(base) { apply($0, $1) }
    }

    static func milestone(_ c: Int, _ enabled: Set<Int>) -> Int? {
        guard c > 0 else { return nil }
        let m: Int?
        if c % 1000 == 0 { m = 1000 } else if c % 1000 == 999 { m = 999 } else if c % 100 == 0 { m = 100 }
        else if c % 100 == 33 { m = 33 } else if c % 100 == 66 { m = 66 } else if c % 100 == 99 { m = 99 } else { m = nil }
        return m.flatMap { enabled.contains($0) ? $0 : nil }
    }

    static func feedback(_ before: Zikir?, _ after: Zikir?, _ ms: Set<Int>) -> Feedback {
        guard let b = before, let a = after else { return .none }
        if a.count == b.count { return b.target > 0 && b.count >= b.target ? .alreadyAtTarget : .none }
        if a.target > 0 && a.count >= a.target && b.count < a.target { return .targetReached }
        if let m = milestone(a.count, ms), a.count > b.count { return .milestone(m) }
        return .tap
    }
}

/// Local queue with tap coalescing: quick taps stay in an unsent draft op;
/// `seal()` makes it immutable. Only sealed ops are sent, so an id the phone
/// saw never changes meaning.
struct OpQueue {
    var sealed: [Op] = []
    var draft: Op?
    var all: [Op] { draft.map { sealed + [$0] } ?? sealed }

    mutating func add(_ zikirId: String, _ n: Int, id: String = UUID().uuidString, now: Double = Date().timeIntervalSince1970 * 1000) {
        if var d = draft, d.kind == .add, d.zikirId == zikirId, (d.n > 0) == (n > 0) {
            d.n += n; draft = d
        } else {
            seal()
            draft = Op(id: id, t: now, kind: .add, zikirId: zikirId, n: n)
        }
    }

    mutating func push(_ kind: OpKind, _ zikirId: String, target: Int = 0, name: String = "",
                       id: String = UUID().uuidString, now: Double = Date().timeIntervalSince1970 * 1000) {
        seal()
        sealed.append(Op(id: id, t: now, kind: kind, zikirId: zikirId, target: target, name: name))
    }

    @discardableResult mutating func seal() -> Bool {
        guard let d = draft else { return false }
        draft = nil
        if d.n != 0 { sealed.append(d) }
        return d.n != 0
    }

    mutating func ack(_ ids: [String]) {
        let a = Set(ids)
        sealed.removeAll { a.contains($0.id) }
    }
}

// MARK: - Voice commands (dictated text -> action)

enum Cmd: Equatable {
    case add(Int), undo(Int), reset, target(Int), new(String, Int), select(String), next, prev, page(Int), status, unknown
}

enum VoiceCommands {
    static let pageCounter = 0, pageList = 1, pageStats = 2, pageSettings = 3

    static func norm(_ s: String) -> String {
        var out = ""
        for ch in s.lowercased() {
            switch ch {
            case "ı", "î": out.append("i")
            case "ğ": out.append("g")
            case "ü", "û": out.append("u")
            case "ş": out.append("s")
            case "ö": out.append("o")
            case "ç": out.append("c")
            case "â": out.append("a")
            default: out.append(ch.isLetter || ch.isNumber || ch == " " ? ch : " ")
            }
        }
        return out.split(separator: " ").joined(separator: " ")
    }

    static let ones: [String: Int] = [
        "sifir": 0, "bir": 1, "iki": 2, "uc": 3, "dort": 4, "bes": 5, "alti": 6, "yedi": 7, "sekiz": 8, "dokuz": 9,
        "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
        "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16,
        "seventeen": 17, "eighteen": 18, "nineteen": 19,
    ]
    static let tens: [String: Int] = [
        "on": 10, "yirmi": 20, "otuz": 30, "kirk": 40, "elli": 50, "altmis": 60, "yetmis": 70, "seksen": 80, "doksan": 90,
        "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90,
    ]

    static func wordValue(_ w: String) -> Int? {
        if let n = Int(w) { return n }
        if let v = ones[w] ?? tens[w] { return v }
        if w == "yuz" || w == "hundred" { return 100 }
        if w == "bin" || w == "thousand" { return 1000 }
        for (k, v) in tens where w.hasPrefix(k) && w.count > k.count {
            if let o = ones[String(w.dropFirst(k.count))] { return v + o }
        }
        if w.hasPrefix("yuz") && w.count > 3, let r = wordValue(String(w.dropFirst(3))), r < 100 { return 100 + r }
        return nil
    }

    static func stem(_ w: String) -> String {
        if wordValue(w) != nil { return w }
        for suf in ["ye", "ya", "e", "a", "i", "u", "den", "dan", "ten", "tan"] where w.count > suf.count + 1 && w.hasSuffix(suf) {
            let base = String(w.dropLast(suf.count))
            if wordValue(base) != nil { return base }
        }
        return w
    }

    static func numbers(_ text: String) -> [Int] {
        var out: [Int] = []
        var cur = -1, any = false
        func flush() { if any { out.append(max(cur, 0)) }; cur = -1; any = false }
        for raw in norm(text).split(separator: " ").map(String.init) {
            let w = stem(raw)
            if !w.isEmpty, w.allSatisfy({ $0.isNumber }) { flush(); out.append(Int(w) ?? 0); continue }
            guard let v = wordValue(w) else { if raw != "and" && raw != "ve" { flush() }; continue }
            if v == 100 { cur = (cur <= 0 ? 1 : cur) * 100; any = true }
            else if v == 1000 { cur = (cur <= 0 ? 1 : cur) * 1000; any = true }
            else if !any { cur = v; any = true }
            else if cur % 10 == 0 && v < (cur % 100 == 0 ? 100 : 10) { cur += v }
            else { flush(); cur = v; any = true }
        }
        flush()
        return out
    }

    private static func has(_ s: String, _ words: String...) -> Bool {
        let padded = " " + s
        return words.contains { padded.contains(" " + $0) }
    }

    static func parse(_ text: String, _ zikirs: [Zikir]) -> Cmd {
        let s = norm(text)
        if s.isEmpty { return .unknown }
        let num = numbers(s).first

        if has(s, "yeni", "new", "olustur", "create") {
            var name = " " + s + " "
            for w in ["yeni zikir", "new dhikr", "new zikir", "zikir olustur", "create dhikr", "baslat", "start", "olustur", "create",
                      "yeni", "new", "hedef", "target", "kadar", "olsun", "until", "up to", "to", "with"] {
                name = name.replacingOccurrences(of: " \(w) ", with: " ")
            }
            let words = name.split(separator: " ").map(String.init).filter { $0.count > 1 && wordValue(stem($0)) == nil }
            return .new(pretty(words, original: text), num ?? 0)
        }
        if has(s, "sifirla", "reset", "sifira") { return .reset }
        if has(s, "istatistik", "stats", "statistic") { return .page(pageStats) }
        if has(s, "ayar", "settings", "setting") { return .page(pageSettings) }
        if has(s, "liste", "zikirler", "list", "dhikrs") { return .page(pageList) }
        if has(s, "sayac", "counter") { return .page(pageCounter) }
        if has(s, "hedef", "target", "goal") { return num.map { .target($0) } ?? .unknown }
        if has(s, "geri al", "undo", "azalt", "eksilt", "geri", "minus", "decrease", "cikar") { return .undo(num ?? 1) }
        if has(s, "ekle", "artir", "arttir", "say", "add", "plus", "increase", "count") { return .add(num ?? 1) }
        if has(s, "sonraki", "next", "siradaki") { return .next }
        if has(s, "onceki", "previous", "prev", "back") { return .prev }
        if has(s, "kac", "kalan", "durum", "how many", "status", "remaining") { return .status }
        if let z = bestZikir(s, zikirs) { return .select(z.id) }
        if let n = num, (1...500).contains(n) { return .add(n) }
        return .unknown
    }

    private static func pretty(_ words: [String], original: String) -> String {
        guard !words.isEmpty else { return "" }
        let kept = original.split(whereSeparator: { $0 == " " }).map(String.init).filter { words.contains(norm($0)) }
        let s = kept.isEmpty ? words.joined(separator: " ") : kept.joined(separator: " ")
        return s.prefix(1).uppercased() + s.dropFirst()
    }

    static func bestZikir(_ s: String, _ zikirs: [Zikir]) -> Zikir? {
        let words = s.split(separator: " ").map(String.init)
        let joined = s.replacingOccurrences(of: " ", with: "")
        var best: Zikir?, bestScore = 0.0
        for z in zikirs {
            let zn = norm(z.name); if zn.isEmpty { continue }
            let zj = zn.replacingOccurrences(of: " ", with: "")
            var score = 0.0
            if joined.contains(zj) { score = 1 } else {
                let k = zn.split(separator: " ").count
                for i in 0...max(0, words.count - k) {
                    let w = words[i..<min(words.count, i + k)].joined()
                    score = max(score, similarity(String(w.prefix(zj.count + 3)), zj))
                }
            }
            if score > bestScore { bestScore = score; best = z }
        }
        return bestScore >= 0.72 ? best : nil
    }

    static func similarity(_ a: String, _ b: String) -> Double {
        let a = Array(a), b = Array(b)
        if a.isEmpty || b.isEmpty { return 0 }
        var d = Array(0...b.count)
        for i in 1...a.count {
            var prev = d[0]; d[0] = i
            for j in 1...b.count {
                let tmp = d[j]
                d[j] = min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] == b[j - 1] ? 0 : 1))
                prev = tmp
            }
        }
        return 1 - Double(d[b.count]) / Double(max(a.count, b.count))
    }
}
