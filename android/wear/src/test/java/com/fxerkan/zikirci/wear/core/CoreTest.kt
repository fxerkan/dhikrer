package com.fxerkan.zikirci.wear.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CoreTest {
    private var seq = 0
    private var clock = 1000L
    private fun queue() = OpQueue(newId = { "w${++seq}" }, now = { clock++ })
    private val base = Snapshot.defaults()

    @Test fun tapsCoalesceAndClampAtTarget() {
        val q = queue()
        repeat(40) { q.add("1", 1) } // target 33
        assertEquals(1, q.all.size)
        val v = Engine.view(base, q.all)
        assertEquals(33, v.zikirs.first { it.id == "1" }.count)
    }

    @Test fun sealedOpsNeverChange() {
        val q = queue()
        q.add("1", 1); q.add("1", 1)
        assertTrue(q.seal())
        val first = q.sealed.single()
        q.add("1", 1)
        assertEquals(first, q.sealed.single())
        assertEquals(2, q.all.size)
    }

    @Test fun ackDropsOnlyConfirmedOps() {
        val q = queue()
        q.add("1", 3); q.push(OpKind.RESET, "2"); q.add("4", 2); q.seal()
        val ids = q.sealed.map { it.id }
        q.ack(listOf(ids[0], ids[1]))
        assertEquals(listOf(ids[2]), q.sealed.map { it.id })
    }

    @Test fun phoneSnapshotPlusPendingAddsUp() {
        // phone already counted 10 on dhikr 4 while the watch counted 5 offline
        val phone = base.copy(zikirs = base.zikirs.map { if (it.id == "4") it.copy(count = 10) else it })
        val q = queue(); repeat(5) { q.add("4", 1) }
        assertEquals(15, Engine.view(phone, q.all).zikirs.first { it.id == "4" }.count)
    }

    @Test fun createSelectAndTarget() {
        val q = queue()
        q.push(OpKind.CREATE, "1734500000000", target = 100, name = "Salavat")
        q.push(OpKind.SET_TARGET, "1734500000000", target = 300)
        val v = Engine.view(base, q.all)
        assertEquals("1734500000000", v.activeId)
        assertEquals(300, v.active!!.target)
        q.push(OpKind.SELECT, "2")
        assertEquals("2", Engine.view(base, q.all).activeId)
    }

    @Test fun feedback() {
        val z = Zikir("1", "S", 33, 32)
        assertEquals(Feedback.TargetReached, Engine.feedback(z, z.copy(count = 33), base.milestones))
        assertEquals(Feedback.AlreadyAtTarget, Engine.feedback(z.copy(count = 33), z.copy(count = 33), base.milestones))
        val y = Zikir("3", "A", 0, 98)
        assertEquals(Feedback.Milestone(99), Engine.feedback(y, y.copy(count = 99), base.milestones))
        assertEquals(Feedback.Tap, Engine.feedback(y.copy(count = 1), y.copy(count = 2), base.milestones))
    }

    @Test fun numbers() {
        assertEquals(listOf(100), VoiceCommands.numbers("yüze kadar"))
        assertEquals(listOf(33), VoiceCommands.numbers("otuz üç"))
        assertEquals(listOf(133), VoiceCommands.numbers("yüz otuz üç"))
        assertEquals(listOf(2000), VoiceCommands.numbers("iki bin"))
        assertEquals(listOf(133), VoiceCommands.numbers("one hundred thirty three"))
        assertEquals(listOf(5), VoiceCommands.numbers("beş ekle"))
        assertEquals(listOf(100), VoiceCommands.numbers("100'e kadar"))
    }

    @Test fun commands() {
        val zs = base.zikirs
        assertEquals(Cmd.New("Salavat", 100), VoiceCommands.parse("yeni zikir salavat yüze kadar", zs))
        assertEquals(Cmd.New("", 100), VoiceCommands.parse("yeni zikir başlat 100'e kadar olsun", zs))
        assertEquals(Cmd.Reset, VoiceCommands.parse("sayacı sıfırla", zs))
        assertEquals(Cmd.Target(99), VoiceCommands.parse("hedefi doksan dokuz yap", zs))
        assertEquals(Cmd.Undo(1), VoiceCommands.parse("geri al", zs))
        assertEquals(Cmd.Add(10), VoiceCommands.parse("on ekle", zs))
        assertEquals(Cmd.Page(VoiceCommands.PAGE_STATS), VoiceCommands.parse("istatistiklere git", zs))
        assertEquals(Cmd.Page(VoiceCommands.PAGE_COUNTER), VoiceCommands.parse("sayaca dön", zs))
        assertEquals(Cmd.Page(VoiceCommands.PAGE_SETTINGS), VoiceCommands.parse("ayarları aç", zs))
        assertEquals(Cmd.Select("5"), VoiceCommands.parse("estağfirullaha geç", zs))
        assertEquals(Cmd.Select("1"), VoiceCommands.parse("subhanallah", zs))
        assertEquals(Cmd.Select("4"), VoiceCommands.parse("la ilahe illallah", zs))
        assertEquals(Cmd.Next, VoiceCommands.parse("sonraki zikir", zs))
        assertEquals(Cmd.Status, VoiceCommands.parse("kaç oldu", zs))
        assertEquals(Cmd.New("Salawat", 33), VoiceCommands.parse("new dhikr salawat up to thirty three", zs))
        assertEquals(Cmd.Unknown, VoiceCommands.parse("hava nasıl", zs))
    }
}
