package com.fxerkan.zikirci.wear

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.speech.RecognizerIntent
import android.view.KeyEvent
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.PagerState
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.rotary.onRotaryScrollEvent
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import android.app.RemoteInput
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.material.Chip
import androidx.wear.compose.material.ChipDefaults
import androidx.wear.compose.material.CircularProgressIndicator
import androidx.wear.compose.material.CompactChip
import androidx.wear.compose.material.HorizontalPageIndicator
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.PageIndicatorState
import androidx.wear.compose.material.Scaffold
import androidx.wear.compose.material.Text
import androidx.wear.compose.material.TimeText
import androidx.wear.compose.material.ToggleChip
import androidx.wear.compose.material.ToggleChipDefaults
import androidx.wear.input.RemoteInputIntentHelper
import com.fxerkan.zikirci.wear.core.Cmd
import com.fxerkan.zikirci.wear.core.Feedback
import com.fxerkan.zikirci.wear.core.Snapshot
import com.fxerkan.zikirci.wear.core.VoiceCommands
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.text.DateFormat
import java.util.Date

/**
 * Wear OS watch app. Page 0 is only the counter (tap anywhere = +1); the dhikr
 * list, statistics and settings are on the pages to the right (swipe).
 * Rotating crown/bezel and extra buttons can count too; hold for a small menu
 * (undo, reset, voice command).
 */
class MainActivity : ComponentActivity() {
    private lateinit var store: WatchStore
    private val toast = mutableStateOf<String?>(null)
    private val goToPage = mutableStateOf<Int?>(null)
    private val editTarget = mutableStateOf(false)
    private var crownAcc = 0f

    private val speech = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        if (r.resultCode != Activity.RESULT_OK) return@registerForActivityResult
        val texts = r.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) ?: return@registerForActivityResult
        runVoice(texts)
    }

    private val nameInput = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        val name = r.data?.let { RemoteInput.getResultsFromIntent(it)?.getCharSequence(KEY_NAME)?.toString()?.trim() }
        if (r.resultCode == Activity.RESULT_OK && !name.isNullOrEmpty()) {
            store.create(name, 0)
            editTarget.value = true // ask for a target right after
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = WatchStore.get(this)
        store.onFeedback = { haptic(it) }
        setContent { App() }
    }

    override fun onResume() { super.onResume(); store.pull() }
    override fun onPause() { store.flush(); super.onPause() }

    override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean {
        val st = store.state.value.settings
        if (st.buttons && event.repeatCount == 0) when (keyCode) {
            KeyEvent.KEYCODE_STEM_1, KeyEvent.KEYCODE_STEM_2, KeyEvent.KEYCODE_STEM_3 -> { store.add(1); return true }
            // wrist gestures (Wear OS accessibility: flick wrist out / in)
            KeyEvent.KEYCODE_NAVIGATE_NEXT -> { store.add(1); return true }
            KeyEvent.KEYCODE_NAVIGATE_PREVIOUS -> { store.add(-1); return true }
        }
        return super.onKeyDown(keyCode, event)
    }

    // ------------------------------------------------------------------ haptics
    private fun vibrator(): Vibrator =
        if (android.os.Build.VERSION.SDK_INT >= 31) getSystemService(VibratorManager::class.java)!!.defaultVibrator
        else @Suppress("DEPRECATION") (getSystemService(VIBRATOR_SERVICE) as Vibrator)

    private fun haptic(f: Feedback) {
        val st = store.state.value.settings
        val v = vibrator()
        when (f) {
            Feedback.Tap -> if (st.tapHaptic) v.vibrate(VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK))
            is Feedback.Milestone -> if (st.milestoneHaptic) v.vibrate(VibrationEffect.createWaveform(
                if (f.at >= 999) longArrayOf(0, 130, 70, 130) else longArrayOf(0, 70), -1))
            Feedback.TargetReached -> {
                if (st.milestoneHaptic || st.tapHaptic) v.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 200, 90, 200, 90, 300), -1))
                say(T.s(store.state.value.view.lang, "done"))
            }
            Feedback.AlreadyAtTarget -> { if (st.tapHaptic) v.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 200, 90, 200), -1)); say(T.s(store.state.value.view.lang, "done") + " ✓") }
            Feedback.None -> {}
        }
    }

    private fun say(msg: String) { toast.value = msg }

    // ------------------------------------------------------------------ voice
    private fun listen() {
        val lang = store.state.value.view.lang
        val i = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, mapOf("tr" to "tr-TR", "ar" to "ar-SA", "id" to "id-ID", "hi" to "hi-IN", "zh" to "zh-CN")[lang] ?: "en-US")
            .putExtra(RecognizerIntent.EXTRA_PROMPT, T.s(lang, "say"))
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
        try { speech.launch(i) } catch (e: Exception) { say(T.s(lang, "noVoice")) }
    }

    private fun runVoice(texts: List<String>) {
        val view = store.state.value.view
        val cmd = texts.asSequence().map { VoiceCommands.parse(it, view.zikirs) }.firstOrNull { it != Cmd.Unknown } ?: Cmd.Unknown
        val lang = view.lang
        when (cmd) {
            is Cmd.Add -> store.add(cmd.n)
            is Cmd.Undo -> store.add(-cmd.n)
            Cmd.Reset -> { store.reset(); say(T.s(lang, "reset") + " ✓") }
            is Cmd.Target -> { store.setTarget(cmd.n); say(T.s(lang, "target") + ": " + cmd.n) }
            is Cmd.New -> {
                val name = cmd.name.ifBlank { ((Snapshot.DHIKR[lang] ?: "Dhikr") + " ") + (view.zikirs.size + 1) }
                store.create(name, cmd.target); goToPage.value = 0; say("$name · ${if (cmd.target > 0) cmd.target else T.s(lang, "free")}")
            }
            is Cmd.Select -> { store.select(cmd.id); goToPage.value = 0 }
            Cmd.Next -> store.next(1)
            Cmd.Prev -> store.next(-1)
            is Cmd.Page -> goToPage.value = cmd.page
            Cmd.Status -> store.active()?.let { say("${it.name}: ${it.count}" + if (it.target > 0) " / ${it.target}" else "") }
            Cmd.Unknown -> say(T.s(lang, "notUnderstood") + ": " + (texts.firstOrNull() ?: ""))
        }
    }

    private fun askName() {
        val lang = store.state.value.view.lang
        val ri = RemoteInput.Builder(KEY_NAME).setLabel(T.s(lang, "newName")).build()
        val i = RemoteInputIntentHelper.createActionRemoteInputIntent()
        RemoteInputIntentHelper.putRemoteInputsExtra(i, listOf(ri))
        try { nameInput.launch(i) } catch (e: Exception) { store.create(((Snapshot.DHIKR[lang] ?: "Dhikr") + " ") + (store.state.value.view.zikirs.size + 1), 0) }
    }

    // ------------------------------------------------------------------ UI
    @Composable
    private fun App() {
        val ui by store.state.collectAsState()
        val accent = parseColor(ui.view.accent)
        val pager = rememberPagerState(pageCount = { 4 })
        val scope = rememberCoroutineScope()
        val jump by goToPage
        LaunchedEffect(jump) { jump?.let { pager.animateScrollToPage(it); goToPage.value = null } }
        LaunchedEffect(ui.settings.keepOn, pager.currentPage) {
            if (ui.settings.keepOn && pager.currentPage == 0) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
        val msg by toast
        LaunchedEffect(msg) { if (msg != null) { delay(2200); toast.value = null } }

        androidx.compose.runtime.CompositionLocalProvider(androidx.compose.ui.platform.LocalLayoutDirection provides
            if (ui.view.lang == "ar") androidx.compose.ui.unit.LayoutDirection.Rtl else androidx.compose.ui.unit.LayoutDirection.Ltr) {
        MaterialTheme {
            Scaffold(
                modifier = Modifier.background(Color.Black),
                timeText = { if (pager.currentPage != 0) TimeText() },
                pageIndicator = { HorizontalPageIndicator(pageIndicatorState = pageState(pager)) },
            ) {
                HorizontalPager(state = pager, modifier = Modifier.fillMaxSize()) { page ->
                    when (page) {
                        0 -> CounterPage(ui, accent, active = pager.currentPage == 0)
                        1 -> ListPage(ui, accent) { scope.launch { pager.animateScrollToPage(0) } }
                        2 -> StatsPage(ui)
                        else -> SettingsPage(ui)
                    }
                }
                if (editTarget.value) TargetEditor(ui, accent) { editTarget.value = false }
                msg?.let { Toast(it) }
            }
        }
        }
    }

    private fun pageState(p: PagerState) = object : PageIndicatorState {
        override val pageOffset: Float get() = p.currentPageOffsetFraction
        override val selectedPage: Int get() = p.currentPage
        override val pageCount: Int get() = p.pageCount
    }

    @Composable
    private fun CounterPage(ui: WatchUi, accent: Color, active: Boolean) {
        val z = ui.view.active
        val lang = ui.view.lang
        val focus = remember { FocusRequester() }
        var menu by remember { mutableStateOf(false) }
        LaunchedEffect(active) { if (active) try { focus.requestFocus() } catch (e: Exception) {} }
        Box(
            Modifier
                .fillMaxSize()
                .background(Color.Black)
                .onRotaryScrollEvent { e ->
                    if (!ui.settings.crown) return@onRotaryScrollEvent false
                    crownAcc += e.verticalScrollPixels
                    // one count per "click" of the crown/bezel (about 40px of scroll)
                    while (crownAcc >= 40f) { crownAcc -= 40f; store.add(1) }
                    while (crownAcc <= -40f) { crownAcc += 40f; store.add(-1) }
                    true
                }
                .focusRequester(focus)
                .focusable()
                .pointerInput(Unit) { detectTapGestures(onTap = { store.add(1) }, onLongPress = { menu = true }) },
            contentAlignment = Alignment.Center,
        ) {
            val progress = if (z != null && z.target > 0) (z.count.toFloat() / z.target).coerceIn(0f, 1f) else 0f
            CircularProgressIndicator(
                progress = progress,
                modifier = Modifier.fillMaxSize().padding(4.dp),
                startAngle = 0f, endAngle = 360f,
                indicatorColor = accent, trackColor = accent.copy(alpha = 0.18f), strokeWidth = 6.dp,
            )
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(z?.name ?: "", color = Color(0xFFBBBBBB), fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(horizontal = 28.dp))
                Text("${z?.count ?: 0}", color = Color.White, fontSize = 64.sp, fontWeight = FontWeight.Light)
                Text(if (z != null && z.target > 0) "/ ${z.target}" else T.s(lang, "free"), color = accent, fontSize = 14.sp)
                if (ui.settings.showControls) {
                    Spacer(Modifier.height(6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        CompactChip(onClick = { store.add(-1) }, label = { Text("−1") })
                        CompactChip(onClick = { listen() }, label = { Text("🎤") })
                    }
                }
            }
            if (menu) Menu(lang, accent) { menu = false }
        }
    }

    @Composable
    private fun Menu(lang: String, accent: Color, close: () -> Unit) {
        var sure by remember { mutableStateOf(false) }
        Column(
            Modifier.fillMaxSize().background(Color(0xEE000000)).padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterVertically),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Chip(onClick = { store.add(-1); close() }, label = { Text(T.s(lang, "undo")) }, modifier = Modifier.fillMaxWidth(), colors = ChipDefaults.secondaryChipColors())
            Chip(onClick = { if (sure) { store.reset(); close() } else sure = true },
                label = { Text(if (sure) T.s(lang, "resetSure") else T.s(lang, "reset"), maxLines = 2) }, modifier = Modifier.fillMaxWidth(),
                colors = ChipDefaults.chipColors(backgroundColor = if (sure) Color(0xFF8A2B2B) else Color(0xFF303030)))
            Chip(onClick = { close(); listen() }, label = { Text(T.s(lang, "voice")) }, modifier = Modifier.fillMaxWidth(),
                colors = ChipDefaults.chipColors(backgroundColor = accent, contentColor = Color.Black))
            CompactChip(onClick = close, label = { Text(T.s(lang, "close")) })
        }
    }

    @Composable
    private fun ListPage(ui: WatchUi, accent: Color, toCounter: () -> Unit) {
        val lang = ui.view.lang
        val list = rememberScalingLazyListState()
        ScalingLazyColumn(Modifier.fillMaxSize(), state = list) {
            item { Text(T.s(lang, "dhikrs"), style = MaterialTheme.typography.title3) }
            item {
                val z = ui.view.active
                Chip(onClick = { editTarget.value = true },
                    label = { Text(T.s(lang, "target") + ": " + (if (z != null && z.target > 0) z.target.toString() else T.s(lang, "free"))) },
                    secondaryLabel = { Text(z?.name ?: "", maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    modifier = Modifier.fillMaxWidth(), colors = ChipDefaults.secondaryChipColors())
            }
            items(ui.view.zikirs.sortedByDescending { it.pinned }) { z ->
                val sel = z.id == ui.view.active?.id
                Chip(
                    onClick = { store.select(z.id); toCounter() },
                    label = { Text(z.name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    secondaryLabel = { Text("${z.count}" + if (z.target > 0) " / ${z.target}" else "") },
                    modifier = Modifier.fillMaxWidth(),
                    colors = if (sel) ChipDefaults.chipColors(backgroundColor = accent, contentColor = Color.Black) else ChipDefaults.secondaryChipColors(),
                )
            }
            item { Chip(onClick = { askName() }, label = { Text("+ " + T.s(lang, "new")) }, modifier = Modifier.fillMaxWidth()) }
            item { Chip(onClick = { listen() }, label = { Text("🎤 " + T.s(lang, "voice")) }, modifier = Modifier.fillMaxWidth(), colors = ChipDefaults.secondaryChipColors()) }
        }
    }

    @Composable
    private fun StatsPage(ui: WatchUi) {
        val lang = ui.view.lang
        val zs = ui.view.zikirs
        ScalingLazyColumn(Modifier.fillMaxSize()) {
            item { Text(T.s(lang, "stats"), style = MaterialTheme.typography.title3) }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    Stat(T.s(lang, "today"), zs.sumOf { it.today })
                    Stat(T.s(lang, "week"), zs.sumOf { it.week })
                }
            }
            items(zs.filter { it.week > 0 || it.count > 0 }.sortedByDescending { it.week }) { z ->
                Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(z.name, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis, fontSize = 13.sp)
                    Text("${z.today} · ${z.week}", fontSize = 13.sp, color = Color(0xFFBBBBBB))
                }
            }
            item {
                val t = if (ui.lastSync == 0L) T.s(lang, "never")
                    else T.s(lang, "synced") + " " + DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(ui.lastSync))
                Text(t + if (ui.pending > 0) "\n${ui.pending} ${T.s(lang, "pending")}" else "",
                    fontSize = 11.sp, color = Color(0xFF888888), textAlign = TextAlign.Center)
            }
        }
    }

    @Composable
    private fun Stat(label: String, n: Int) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text("$n", fontSize = 26.sp)
            Text(label, fontSize = 11.sp, color = Color(0xFFAAAAAA))
        }
    }

    @Composable
    private fun SettingsPage(ui: WatchUi) {
        val lang = ui.view.lang
        val s = ui.settings
        ScalingLazyColumn(Modifier.fillMaxSize()) {
            item { Text(T.s(lang, "settings"), style = MaterialTheme.typography.title3) }
            item { Toggle(T.s(lang, "tapHaptic"), s.tapHaptic) { v -> store.updateSettings { it.copy(tapHaptic = v) } } }
            item { Toggle(T.s(lang, "milestoneHaptic"), s.milestoneHaptic) { v -> store.updateSettings { it.copy(milestoneHaptic = v) } } }
            item { Toggle(T.s(lang, "crown"), s.crown) { v -> store.updateSettings { it.copy(crown = v) } } }
            item { Toggle(T.s(lang, "buttons"), s.buttons) { v -> store.updateSettings { it.copy(buttons = v) } } }
            item { Toggle(T.s(lang, "showControls"), s.showControls) { v -> store.updateSettings { it.copy(showControls = v) } } }
            item { Toggle(T.s(lang, "keepOn"), s.keepOn) { v -> store.updateSettings { it.copy(keepOn = v) } } }
            item { Chip(onClick = { store.flush(); store.pull() }, label = { Text(T.s(lang, "syncNow")) }, modifier = Modifier.fillMaxWidth(), colors = ChipDefaults.secondaryChipColors()) }
        }
    }

    @Composable
    private fun Toggle(label: String, on: Boolean, set: (Boolean) -> Unit) {
        ToggleChip(
            checked = on, onCheckedChange = set,
            label = { Text(label, maxLines = 2) },
            toggleControl = { androidx.wear.compose.material.Icon(imageVector = ToggleChipDefaults.switchIcon(on), contentDescription = null) },
            modifier = Modifier.fillMaxWidth(),
        )
    }

    @Composable
    private fun TargetEditor(ui: WatchUi, accent: Color, close: () -> Unit) {
        val lang = ui.view.lang
        val z = ui.view.active ?: return close()
        Column(
            Modifier.fillMaxSize().background(Color(0xF2000000)).padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterVertically),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(z.name, fontSize = 12.sp, color = Color(0xFFBBBBBB), maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(if (z.target > 0) "${z.target}" else T.s(lang, "free"), fontSize = 34.sp, color = accent)
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                CompactChip(onClick = { store.setTarget(maxOf(0, z.target - 10)) }, label = { Text("−10") })
                CompactChip(onClick = { store.setTarget(maxOf(0, z.target - 1)) }, label = { Text("−1") })
                CompactChip(onClick = { store.setTarget(z.target + 1) }, label = { Text("+1") })
                CompactChip(onClick = { store.setTarget(z.target + 10) }, label = { Text("+10") })
            }
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                for (p in listOf(0, 33, 99, 100, 1000)) CompactChip(onClick = { store.setTarget(p) },
                    label = { Text(if (p == 0) "∞" else "$p", fontSize = 11.sp) }, modifier = Modifier.width(36.dp))
            }
            CompactChip(onClick = close, label = { Text("✓") }, colors = ChipDefaults.chipColors(backgroundColor = accent, contentColor = Color.Black))
        }
    }

    @Composable
    private fun Toast(text: String) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.BottomCenter) {
            Text(text, modifier = Modifier.padding(bottom = 26.dp).background(Color(0xDD222222)).padding(horizontal = 10.dp, vertical = 4.dp),
                fontSize = 13.sp, textAlign = TextAlign.Center)
        }
    }

    private fun parseColor(s: String): Color {
        val t = s.trim()
        try {
            if (t.startsWith("#") && (t.length == 7 || t.length == 4)) {
                val hex = if (t.length == 4) t.drop(1).map { "$it$it" }.joinToString("") else t.drop(1)
                return Color(0xFF000000 or hex.toLong(16))
            }
            Regex("rgba?\\(\\s*(\\d+)[ ,]+(\\d+)[ ,]+(\\d+)").find(t)?.let { m ->
                val (r, g, b) = m.destructured
                return Color(r.toInt(), g.toInt(), b.toInt())
            }
        } catch (e: Exception) {}
        return Color(0xFFD4A24C)
    }

    companion object { private const val KEY_NAME = "name" }
}
