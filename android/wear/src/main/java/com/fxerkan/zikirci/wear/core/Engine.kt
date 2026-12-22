package com.fxerkan.zikirci.wear.core

/*
 * Watch-side sync model (protocol: docs/watch.md). Pure Kotlin, no Android, so
 * it is unit-tested on the JVM and shared in spirit with the Apple Watch code.
 *
 * What the watch shows = the phone's last snapshot + every local operation the
 * phone has not acknowledged yet. Each operation has a unique id; the phone
 * applies each id once and lists it in "acked", then the watch drops it. So
 * counting on the watch with no phone nearby, and on both sides at once,
 * simply adds up when they meet again.
 */

data class Zikir(
    val id: String,
    val name: String,
    val target: Int,
    val count: Int,
    val pinned: Boolean = false,
    val today: Int = 0,
    val week: Int = 0,
)

data class Snapshot(
    val activeId: String?,
    val zikirs: List<Zikir>,
    val lang: String = "tr",
    val dark: Boolean = true,
    val accent: String = "",
    val theme: String = "nocturne",
    val haptic: Boolean = true,
    val milestones: Set<Int> = setOf(33, 66, 99, 100, 999, 1000),
    val rev: Long = 0,
) {
    val active: Zikir? get() = zikirs.firstOrNull { it.id == activeId } ?: zikirs.firstOrNull()

    companion object {
        /** Same ids and names as the phone's first-run list, so early watch counts land on the right dhikr. */
        val DHIKR = mapOf("tr" to "Zikir", "en" to "Dhikr", "ar" to "ذكر", "id" to "Zikir", "hi" to "ज़िक्र", "zh" to "赞念")
        fun defaults(lang: String = "tr") = Snapshot(
            activeId = "100",
            lang = lang,
            zikirs = listOf(
                Zikir("100", DHIKR[lang] ?: "Dhikr", 99, 0, pinned = true),
                Zikir("1", "Sübhanallah", 33, 0),
                Zikir("2", "Elhamdülillah", 33, 0),
                Zikir("3", "Allahu Ekber", 0, 0),
                Zikir("4", "La ilahe illallah", 100, 0),
                Zikir("5", "Estağfirullah", 2000, 0),
            ),
        )
    }
}

enum class OpKind(val wire: String) {
    ADD("add"), RESET("reset"), SET_TARGET("setTarget"), SELECT("select"), CREATE("create");
    companion object { fun of(s: String) = entries.firstOrNull { it.wire == s } }
}

data class Op(
    val id: String,
    val t: Long,
    val kind: OpKind,
    val zikirId: String,
    val n: Int = 0,
    val target: Int = 0,
    val name: String = "",
)

/** What a tap or an add did, for haptics. */
sealed class Feedback {
    object None : Feedback()
    object Tap : Feedback()
    data class Milestone(val at: Int) : Feedback()
    object TargetReached : Feedback()
    object AlreadyAtTarget : Feedback()
}

object Engine {
    fun apply(s: Snapshot, op: Op): Snapshot {
        val z = s.zikirs.firstOrNull { it.id == op.zikirId }
        return when (op.kind) {
            OpKind.ADD -> if (z == null) s else {
                val next = if (op.n > 0) {
                    val k = if (z.target > 0) minOf(op.n, maxOf(0, z.target - z.count)) else op.n
                    z.copy(count = z.count + k, today = z.today + k, week = z.week + k)
                } else z.copy(count = maxOf(0, z.count + op.n))
                s.replace(next)
            }
            OpKind.RESET -> if (z == null) s else s.replace(z.copy(count = 0))
            OpKind.SET_TARGET -> if (z == null) s else s.replace(z.copy(target = maxOf(0, op.target)))
            OpKind.SELECT -> if (z == null) s else s.copy(activeId = z.id)
            OpKind.CREATE -> if (z != null || op.name.isBlank()) s else
                s.copy(zikirs = s.zikirs + Zikir(op.zikirId, op.name.take(60), maxOf(0, op.target), 0), activeId = op.zikirId)
        }
    }

    fun view(base: Snapshot, pending: List<Op>): Snapshot =
        pending.sortedBy { it.t }.fold(base) { acc, op -> apply(acc, op) }

    /** Drop the operations the phone has confirmed. */
    fun prune(pending: List<Op>, acked: Collection<String>): List<Op> {
        if (acked.isEmpty()) return pending
        val a = acked.toHashSet()
        return pending.filterNot { it.id in a }
    }

    fun milestoneFor(c: Int, enabled: Set<Int>): Int? {
        if (c <= 0) return null
        val m = when {
            c % 1000 == 0 -> 1000
            c % 1000 == 999 -> 999
            c % 100 == 0 -> 100
            c % 100 == 33 -> 33
            c % 100 == 66 -> 66
            c % 100 == 99 -> 99
            else -> null
        }
        return m?.takeIf { it in enabled }
    }

    /** Feedback for going from [before] to [after] on the same dhikr. */
    fun feedback(before: Zikir?, after: Zikir?, milestones: Set<Int>): Feedback {
        if (before == null || after == null) return Feedback.None
        if (after.count == before.count) return if (before.target > 0 && before.count >= before.target) Feedback.AlreadyAtTarget else Feedback.None
        if (after.target > 0 && after.count >= after.target && before.count < after.target) return Feedback.TargetReached
        val m = milestoneFor(after.count, milestones)
        return if (m != null && after.count > before.count) Feedback.Milestone(m) else Feedback.Tap
    }

    private fun Snapshot.replace(z: Zikir) = copy(zikirs = zikirs.map { if (it.id == z.id) z else it })
}

/**
 * Local operation queue with tap coalescing: quick taps on one dhikr are kept
 * in an open "draft" op that is not sent yet; [seal] (after a pause, on page
 * change or app pause) turns it into an immutable op. Only sealed ops are sent,
 * so an id the phone saw never changes meaning, and the queue stays small even
 * after thousands of offline taps.
 */
class OpQueue(sealed: List<Op> = emptyList(), private val newId: () -> String, private val now: () -> Long) {
    var sealed: List<Op> = sealed
        private set
    var draft: Op? = null
        private set

    val all: List<Op> get() = draft?.let { sealed + it } ?: sealed

    fun add(zikirId: String, n: Int) {
        val d = draft
        if (d != null && d.kind == OpKind.ADD && d.zikirId == zikirId && (d.n > 0) == (n > 0)) {
            draft = d.copy(n = d.n + n)
        } else {
            seal()
            draft = Op(newId(), now(), OpKind.ADD, zikirId, n = n)
        }
    }

    fun push(kind: OpKind, zikirId: String, target: Int = 0, name: String = "") {
        seal()
        sealed = sealed + Op(newId(), now(), kind, zikirId, target = target, name = name)
    }

    /** Returns true when something was sealed (caller should send). */
    fun seal(): Boolean {
        val d = draft ?: return false
        draft = null
        if (d.n != 0) sealed = sealed + d
        return d.n != 0
    }

    fun ack(acked: Collection<String>) { sealed = Engine.prune(sealed, acked) }
}
