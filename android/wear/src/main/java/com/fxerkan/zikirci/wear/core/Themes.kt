package com.fxerkan.zikirci.wear.core

/*
 * The phone app's 10 themes (webapp-handoff/Zikirci.dc.html THEME_META + CSS tokens),
 * so the watch looks like the phone. Same ids as the phone's `theme` in the sync snapshot.
 * Colors are 0xAARRGGBB. Shape = the phone's counter button shape for that theme.
 */
enum class Shape { CIRCLE, SOFT, SQUARE }

data class WatchTheme(
    val id: String,
    val bg: Long,
    val surface: Long,
    val accent: Long,
    val dark: Boolean,
    val shape: Shape,
) {
    val text: Long get() = if (dark) 0xFFE9E9ED else 0xFF201E1D
}

object Themes {
    val all = listOf(
        WatchTheme("nocturne", 0xFF161826, 0xFF232532, 0xFF9184D9, true, Shape.SOFT),
        WatchTheme("okyanus", 0xFF121A2B, 0xFF1C2639, 0xFF5B8EF2, true, Shape.SOFT),
        WatchTheme("zumrut", 0xFF101B16, 0xFF1A281F, 0xFF3FC487, true, Shape.CIRCLE),
        WatchTheme("kehribar", 0xFF1E1A11, 0xFF2A2416, 0xFFE8A33D, true, Shape.SOFT),
        WatchTheme("yakut", 0xFF221319, 0xFF301C24, 0xFFE85464, true, Shape.CIRCLE),
        WatchTheme("modernist", 0xFFF3F2F2, 0xFFEAE9E9, 0xFFEC3013, false, Shape.SQUARE),
        WatchTheme("gul", 0xFFFBF4F8, 0xFFF5E9EF, 0xFFE75A9E, false, Shape.CIRCLE),
        WatchTheme("lavanta", 0xFFF4F2FA, 0xFFEBE7F4, 0xFF8F77DD, false, Shape.CIRCLE),
        WatchTheme("kum", 0xFFF6F1E8, 0xFFEDE5D6, 0xFFC1932F, false, Shape.SQUARE),
        WatchTheme("buz", 0xFFEEF3F7, 0xFFE2EAF1, 0xFF549BCE, false, Shape.SOFT),
    )

    private val names = mapOf(
        "nocturne" to listOf("Gece", "Night", "ليل", "Malam", "रात", "夜色"),
        "okyanus" to listOf("Okyanus", "Ocean", "محيط", "Samudra", "सागर", "海洋"),
        "zumrut" to listOf("Zümrüt", "Emerald", "زمرد", "Zamrud", "पन्ना", "翡翠"),
        "kehribar" to listOf("Kehribar", "Amber", "كهرمان", "Ambar", "अंबर", "琥珀"),
        "yakut" to listOf("Yakut", "Ruby", "ياقوت", "Delima", "माणिक", "红宝石"),
        "modernist" to listOf("Modern", "Modern", "حديث", "Modern", "आधुनिक", "现代"),
        "gul" to listOf("Gül", "Rose", "ورد", "Mawar", "गुलाब", "玫瑰"),
        "lavanta" to listOf("Lavanta", "Lavender", "خزامى", "Lavender", "लैवेंडर", "薰衣草"),
        "kum" to listOf("Kum", "Sand", "رمل", "Pasir", "रेत", "沙色"),
        "buz" to listOf("Buz", "Ice", "جليد", "Es", "बर्फ़", "冰蓝"),
    )
    private val langs = listOf("tr", "en", "ar", "id", "hi", "zh")

    fun name(id: String, lang: String): String =
        names[id]?.get(langs.indexOf(lang).takeIf { it >= 0 } ?: 1) ?: id

    /** Watch choice wins; empty choice = follow the phone; unknown = the phone's default (nocturne). */
    fun resolve(phone: String, choice: String): WatchTheme =
        all.firstOrNull { it.id == choice.ifEmpty { phone } } ?: all[0]

    /** Settings cycle: follow phone ("") -> each theme -> back to follow phone. */
    fun next(choice: String): String {
        val i = all.indexOfFirst { it.id == choice }
        return if (i == all.lastIndex) "" else all[i + 1].id
    }
}
