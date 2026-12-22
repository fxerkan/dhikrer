package com.fxerkan.zikirci.wear.core

import org.junit.Assert.assertEquals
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

    @Test fun namesInEveryLanguage() {
        assertEquals("Okyanus", Themes.name("okyanus", "tr"))
        assertEquals("Ocean", Themes.name("okyanus", "xx"))
        assertEquals("海洋", Themes.name("okyanus", "zh"))
    }
}
