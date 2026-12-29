package com.fxerkan.zikirci.wear.core

/*
 * The phone app's 10 themes (webapp-handoff/Zikirci.dc.html THEME_META) by their accent color and
 * button shape. Same ids as the phone's `theme` in the sync snapshot. The background is always
 * black, also for the phone's light themes: Play Wear quality WO-V13 requires it. `surface` (chips,
 * messages) is a dark tint of the theme. Colors are 0xAARRGGBB.
 */
enum class Shape { CIRCLE, SOFT, SQUARE }

data class WatchTheme(
    val id: String,
    val surface: Long,
    val accent: Long,
    val shape: Shape,
) {
    val bg: Long get() = 0xFF000000
    val text: Long get() = 0xFFE9E9ED
}

object Themes {
    val all = listOf(
        WatchTheme("nocturne", 0xFF232532, 0xFF9184D9, Shape.SOFT),
        WatchTheme("okyanus", 0xFF1C2639, 0xFF5B8EF2, Shape.SOFT),
        WatchTheme("zumrut", 0xFF1A281F, 0xFF3FC487, Shape.CIRCLE),
        WatchTheme("kehribar", 0xFF2A2416, 0xFFE8A33D, Shape.SOFT),
        WatchTheme("yakut", 0xFF301C24, 0xFFE85464, Shape.CIRCLE),
        WatchTheme("modernist", 0xFF2E1D1A, 0xFFEC3013, Shape.SQUARE),
        WatchTheme("gul", 0xFF301C26, 0xFFE75A9E, Shape.CIRCLE),
        WatchTheme("lavanta", 0xFF262232, 0xFF8F77DD, Shape.CIRCLE),
        WatchTheme("kum", 0xFF2B2519, 0xFFC1932F, Shape.SQUARE),
        WatchTheme("buz", 0xFF1A262F, 0xFF549BCE, Shape.SOFT),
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
