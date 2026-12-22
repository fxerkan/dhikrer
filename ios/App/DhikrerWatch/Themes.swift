import SwiftUI

/// The phone app's 10 themes (webapp-handoff/Zikirci.dc.html THEME_META + CSS tokens), so the
/// watch looks like the phone. Same ids as the phone's `theme` in the sync snapshot. Copies:
/// android/wear/.../core/Themes.kt, huawei/watch/.../common/themes.js (tools/watch-tests/themes.test.cjs
/// checks they all match the phone).
enum ThemeShape { case circle, soft, square }

struct WatchTheme {
    let id: String
    let bg: UInt32, surface: UInt32, accent: UInt32
    let dark: Bool
    let shape: ThemeShape

    var bgColor: Color { Color(rgb: bg) }
    var surfaceColor: Color { Color(rgb: surface) }
    var accentColor: Color { Color(rgb: accent) }
    var text: Color { dark ? Color(rgb: 0xE9E9ED) : Color(rgb: 0x201E1D) }
    var muted: Color { text.opacity(0.65) }
    var scheme: ColorScheme { dark ? .dark : .light }

    /// The phone's counter button shape for this theme.
    var buttonShape: AnyShape {
        switch shape {
        case .circle: return AnyShape(Circle())
        case .soft: return AnyShape(RoundedRectangle(cornerRadius: 30, style: .continuous))
        case .square: return AnyShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
    }
}

enum Themes {
    static let all: [WatchTheme] = [
        WatchTheme(id: "nocturne", bg: 0x161826, surface: 0x232532, accent: 0x9184D9, dark: true, shape: .soft),
        WatchTheme(id: "okyanus", bg: 0x121A2B, surface: 0x1C2639, accent: 0x5B8EF2, dark: true, shape: .soft),
        WatchTheme(id: "zumrut", bg: 0x101B16, surface: 0x1A281F, accent: 0x3FC487, dark: true, shape: .circle),
        WatchTheme(id: "kehribar", bg: 0x1E1A11, surface: 0x2A2416, accent: 0xE8A33D, dark: true, shape: .soft),
        WatchTheme(id: "yakut", bg: 0x221319, surface: 0x301C24, accent: 0xE85464, dark: true, shape: .circle),
        WatchTheme(id: "modernist", bg: 0xF3F2F2, surface: 0xEAE9E9, accent: 0xEC3013, dark: false, shape: .square),
        WatchTheme(id: "gul", bg: 0xFBF4F8, surface: 0xF5E9EF, accent: 0xE75A9E, dark: false, shape: .circle),
        WatchTheme(id: "lavanta", bg: 0xF4F2FA, surface: 0xEBE7F4, accent: 0x8F77DD, dark: false, shape: .circle),
        WatchTheme(id: "kum", bg: 0xF6F1E8, surface: 0xEDE5D6, accent: 0xC1932F, dark: false, shape: .square),
        WatchTheme(id: "buz", bg: 0xEEF3F7, surface: 0xE2EAF1, accent: 0x549BCE, dark: false, shape: .soft),
    ]

    private static let names: [String: [String]] = [
        "nocturne": ["Gece", "Night", "ليل", "Malam", "रात", "夜色"],
        "okyanus": ["Okyanus", "Ocean", "محيط", "Samudra", "सागर", "海洋"],
        "zumrut": ["Zümrüt", "Emerald", "زمرد", "Zamrud", "पन्ना", "翡翠"],
        "kehribar": ["Kehribar", "Amber", "كهرمان", "Ambar", "अंबर", "琥珀"],
        "yakut": ["Yakut", "Ruby", "ياقوت", "Delima", "माणिक", "红宝石"],
        "modernist": ["Modern", "Modern", "حديث", "Modern", "आधुनिक", "现代"],
        "gul": ["Gül", "Rose", "ورد", "Mawar", "गुलाब", "玫瑰"],
        "lavanta": ["Lavanta", "Lavender", "خزامى", "Lavender", "लैवेंडर", "薰衣草"],
        "kum": ["Kum", "Sand", "رمل", "Pasir", "रेत", "沙色"],
        "buz": ["Buz", "Ice", "جليد", "Es", "बर्फ़", "冰蓝"],
    ]
    private static let langs = ["tr", "en", "ar", "id", "hi", "zh"]

    static func name(_ id: String, _ lang: String) -> String {
        names[id]?[langs.firstIndex(of: lang) ?? 1] ?? id
    }

    /// Watch choice wins; nil/empty = follow the phone; unknown = nocturne (the phone's default).
    static func resolve(phone: String?, choice: String?) -> WatchTheme {
        let id = (choice?.isEmpty == false ? choice : phone) ?? ""
        return all.first { $0.id == id } ?? all[0]
    }

    /// Settings cycle: follow phone (nil) -> each theme -> follow phone.
    static func next(_ choice: String?) -> String? {
        guard let c = choice, let i = all.firstIndex(where: { $0.id == c }) else { return all[0].id }
        return i == all.count - 1 ? nil : all[i + 1].id
    }
}

extension Color {
    init(rgb: UInt32) {
        self.init(red: Double((rgb >> 16) & 255) / 255, green: Double((rgb >> 8) & 255) / 255, blue: Double(rgb & 255) / 255)
    }
}
