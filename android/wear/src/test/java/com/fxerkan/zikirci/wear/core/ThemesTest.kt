package com.fxerkan.zikirci.wear.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ThemesTest {
    @Test fun followsPhoneUnlessWatchChooses() {
        assertEquals("okyanus", Themes.resolve("okyanus", "").id)
        assertEquals("gul", Themes.resolve("okyanus", "gul").id)
        assertEquals("nocturne", Themes.resolve("nope", "").id)
    }

    @Test fun cycleVisitsEveryThemeThenFollowsPhoneAgain() {
        var c = ""; val seen = mutableListOf<String>()
        repeat(Themes.all.size) { c = Themes.next(c); seen += c }
        assertEquals(Themes.all.map { it.id }, seen)
        assertEquals("", Themes.next(c))
    }

    /** Play Wear quality WO-V13: black background, whatever the phone's theme; text and accent stay readable. */
    @Test fun blackBackgroundInEveryTheme() {
        for (t in Themes.all) {
            assertEquals(t.id, 0xFF000000, t.bg)
            assertTrue(t.id, contrast(t.text, t.surface) >= 7 && contrast(t.accent, t.bg) >= 4.5)
        }
    }

    private fun contrast(a: Long, b: Long): Double {
        fun lum(c: Long) = listOf(16 to 0.2126, 8 to 0.7152, 0 to 0.0722).sumOf { (shift, w) ->
            val v = ((c shr shift) and 0xFF) / 255.0
            w * if (v <= 0.04045) v / 12.92 else Math.pow((v + 0.055) / 1.055, 2.4)
        }
        val (x, y) = lum(a) to lum(b)
        return (maxOf(x, y) + 0.05) / (minOf(x, y) + 0.05)
    }

    @Test fun namesInEveryLanguage() {
        assertEquals("Okyanus", Themes.name("okyanus", "tr"))
        assertEquals("Ocean", Themes.name("okyanus", "xx"))
        assertEquals("海洋", Themes.name("okyanus", "zh"))
    }
}
