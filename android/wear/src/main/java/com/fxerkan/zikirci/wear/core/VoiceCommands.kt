package com.fxerkan.zikirci.wear.core

/**
 * Spoken commands on the watch (Turkish and English). The watch's own speech
 * input (RecognizerIntent / dictation) gives text; this turns it into an action.
 * A smaller cousin of the phone's assets/app/voice/commands.js.
 */
sealed class Cmd {
    data class Add(val n: Int) : Cmd()
    data class Undo(val n: Int) : Cmd()
    object Reset : Cmd()
    data class Target(val n: Int) : Cmd()
    data class New(val name: String, val target: Int) : Cmd()
    data class Select(val id: String) : Cmd()
    object Next : Cmd()
    object Prev : Cmd()
    data class Page(val page: Int) : Cmd() // 0 counter, 1 list, 2 stats, 3 settings
    object Status : Cmd()
    object Unknown : Cmd()
}

object VoiceCommands {
    const val PAGE_COUNTER = 0
    const val PAGE_LIST = 1
    const val PAGE_STATS = 2
    const val PAGE_SETTINGS = 3

    fun norm(s: String): String {
        val sb = StringBuilder()
        for (ch in s.lowercase()) sb.append(
            when (ch) {
                'ı', 'î' -> 'i'; 'ğ' -> 'g'; 'ü', 'û' -> 'u'; 'ş' -> 's'; 'ö' -> 'o'; 'ç' -> 'c'; 'â' -> 'a'
                '\'', '’' -> ' '
                else -> if (ch.isLetterOrDigit() || ch == ' ') ch else ' '
            }
        )
        return sb.toString().replace(Regex("\\s+"), " ").trim()
    }

    private val ONES = mapOf(
        "sifir" to 0, "bir" to 1, "iki" to 2, "uc" to 3, "dort" to 4, "bes" to 5, "alti" to 6, "yedi" to 7, "sekiz" to 8, "dokuz" to 9,
        "zero" to 0, "one" to 1, "two" to 2, "three" to 3, "four" to 4, "five" to 5, "six" to 6, "seven" to 7, "eight" to 8, "nine" to 9,
        "ten" to 10, "eleven" to 11, "twelve" to 12, "thirteen" to 13, "fourteen" to 14, "fifteen" to 15, "sixteen" to 16,
        "seventeen" to 17, "eighteen" to 18, "nineteen" to 19,
    )
    private val TENS = mapOf(
        "on" to 10, "yirmi" to 20, "otuz" to 30, "kirk" to 40, "elli" to 50, "altmis" to 60, "yetmis" to 70, "seksen" to 80, "doksan" to 90,
        "twenty" to 20, "thirty" to 30, "forty" to 40, "fifty" to 50, "sixty" to 60, "seventy" to 70, "eighty" to 80, "ninety" to 90,
    )

    /** Strip Turkish case endings from a number word ("yüze", "otuzüç'e" -> "yuz", "otuzuc"). */
    private fun stem(w: String): String {
        if (w.all { it.isDigit() } || wordValue(w) != null) return w
        for (suf in listOf("ye", "ya", "e", "a", "i", "u", "den", "dan", "ten", "tan")) {
            if (w.length > suf.length + 1 && w.endsWith(suf)) {
                val base = w.dropLast(suf.length)
                if (wordValue(base) != null) return base
            }
        }
        return w
    }

    private fun wordValue(w: String): Int? {
        w.toIntOrNull()?.let { return it }
        ONES[w]?.let { return it }
        TENS[w]?.let { return it }
        if (w == "yuz" || w == "hundred") return 100
        if (w == "bin" || w == "thousand") return 1000
        // glued Turkish numbers like "otuzuc", "yuzelli"
        for ((k, v) in TENS) if (w.startsWith(k) && w.length > k.length) ONES[w.removePrefix(k)]?.let { return v + it }
        if (w.startsWith("yuz") && w.length > 3) wordValue(w.removePrefix("yuz"))?.let { if (it < 100) return 100 + it }
        return null
    }

    /** All numbers mentioned, in order. Handles digits and number words. */
    fun numbers(text: String): List<Int> {
        val out = ArrayList<Int>()
        var cur = -1
        var any = false
        fun flush() { if (any) out.add(cur.coerceAtLeast(0)); cur = -1; any = false }
        for (raw in norm(text).split(' ')) {
            val w = stem(raw)
            if (w.all { it.isDigit() } && w.isNotEmpty()) { flush(); out.add(w.toInt()); continue }
            val v = wordValue(w)
            if (v == null) { if (raw != "and" && raw != "ve") flush(); continue }
            when {
                v == 100 -> { cur = (if (cur <= 0) 1 else cur) * 100; any = true }
                v == 1000 -> { cur = (if (cur <= 0) 1 else cur) * 1000; any = true }
                !any -> { cur = v; any = true }
                // "yirmi beş": 20 + 5, "yüz otuz": 100 + 30
                cur % 10 == 0 && v < (if (cur % 100 == 0) 100 else 10) -> cur += v
                else -> { flush(); cur = v; any = true }
            }
        }
        flush()
        return out
    }

    private fun has(s: String, vararg words: String) = words.any { w -> Regex("(^| )$w").containsMatchIn(s) }

    fun parse(text: String, zikirs: List<Zikir>): Cmd {
        val s = norm(text)
        if (s.isEmpty()) return Cmd.Unknown
        val num = numbers(s).firstOrNull()

        if (has(s, "yeni", "new", "olustur", "create")) {
            val target = num ?: 0
            var name = s
            for (w in listOf("yeni zikir", "new dhikr", "new zikir", "zikir olustur", "create dhikr", "baslat", "start", "olustur", "create",
                    "yeni", "new", "hedef", "target", "kadar", "olsun", "until", "up to", "to", "with")) name = name.replace(Regex("(^| )$w( |$)"), " ")
            name = name.split(' ').filter { it.length > 1 && wordValue(stem(it)) == null }.joinToString(" ").trim()
            return Cmd.New(prettyName(name, text), target)
        }
        if (has(s, "sifirla", "reset", "sifira")) return Cmd.Reset
        if (has(s, "istatistik", "stats", "statistic")) return Cmd.Page(PAGE_STATS)
        if (has(s, "ayar", "settings", "setting")) return Cmd.Page(PAGE_SETTINGS)
        if (has(s, "liste", "zikirler", "list", "dhikrs")) return Cmd.Page(PAGE_LIST)
        if (has(s, "sayac", "counter")) return Cmd.Page(PAGE_COUNTER)
        if (has(s, "hedef", "target", "goal")) return if (num != null) Cmd.Target(num) else Cmd.Unknown
        if (has(s, "geri al", "undo", "azalt", "eksilt", "geri", "minus", "decrease", "cikar")) return Cmd.Undo(num ?: 1)
        if (has(s, "ekle", "artir", "arttir", "say", "add", "plus", "increase", "count")) return Cmd.Add(num ?: 1)
        if (has(s, "sonraki", "next", "siradaki")) return Cmd.Next
        if (has(s, "onceki", "previous", "prev", "back")) return Cmd.Prev
        if (has(s, "kac", "kalan", "durum", "how many", "status", "remaining")) return Cmd.Status
        bestZikir(s, zikirs)?.let { return Cmd.Select(it.id) }
        if (num != null && num in 1..500) return Cmd.Add(num)
        return Cmd.Unknown
    }

    private fun prettyName(n: String, original: String): String {
        if (n.isBlank()) return ""
        // keep the user's own spelling where the normalized words appear in order
        val words = original.split(Regex("\\s+")).filter { norm(it).isNotEmpty() && norm(it) in n.split(' ') }
        val s = if (words.isNotEmpty()) words.joinToString(" ") else n
        return s.replaceFirstChar { it.uppercase() }
    }

    /** Find a dhikr named in the text ("sübhanallaha geç", "switch to estağfirullah"). */
    fun bestZikir(s: String, zikirs: List<Zikir>): Zikir? {
        val words = s.split(' ')
        var best: Zikir? = null
        var bestScore = 0.0
        for (z in zikirs) {
            val zn = norm(z.name)
            if (zn.isEmpty()) continue
            val joined = s.replace(" ", "")
            val zj = zn.replace(" ", "")
            val score = when {
                joined.contains(zj) -> 1.0
                else -> {
                    // compare with each window of the same word count
                    val k = zn.split(' ').size
                    (0..maxOf(0, words.size - k)).maxOfOrNull { i ->
                        val w = words.subList(i, minOf(words.size, i + k)).joinToString("")
                        similarity(w.take(zj.length + 3), zj)
                    } ?: 0.0
                }
            }
            if (score > bestScore) { bestScore = score; best = z }
        }
        return if (bestScore >= 0.72) best else null
    }

    fun similarity(a: String, b: String): Double {
        if (a.isEmpty() || b.isEmpty()) return 0.0
        val d = IntArray(b.length + 1) { it }
        for (i in 1..a.length) {
            var prev = d[0]; d[0] = i
            for (j in 1..b.length) {
                val tmp = d[j]
                d[j] = minOf(d[j] + 1, d[j - 1] + 1, prev + if (a[i - 1] == b[j - 1]) 0 else 1)
                prev = tmp
            }
        }
        return 1.0 - d[b.length].toDouble() / maxOf(a.length, b.length)
    }
}
