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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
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
import com.fxerkan.zikirci.wear.core.Themes
import com.fxerkan.zikirci.wear.core.WatchTheme
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.text.DateFormat
import java.util.Date

/**
 * Wear OS watch app. Page 0 is only the counter (tap anywhere = +1); the dhikr
 * list, statistics and settings are on the pages to the right (swipe).
 * Rotating crown/bezel and extra buttons can count too; hold to start the dhikr again
 * (undo, reset, voice command).
 */
private val LocalTh = androidx.compose.runtime.staticCompositionLocalOf { Themes.all[0] }

class MainActivity : ComponentActivity() {
    private lateinit var store: WatchStore
    private val toast = mutableStateOf<String?>(null)
    private val goToPage = mutableStateOf<Int?>(null)
    private val editTarget = mutableStateOf(false)
    /** Restart question: true = target just reached, false = asked by a long press. */
    private val askRestart = mutableStateOf<Boolean?>(null)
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
                askRestart.value = true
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
        val th = Themes.resolve(ui.view.theme, ui.settings.theme)
        val accent = Color(th.accent)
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
        val fg = Color(th.text)
        MaterialTheme(colors = androidx.wear.compose.material.Colors(
            primary = accent, primaryVariant = accent, secondary = accent, secondaryVariant = accent,
            background = Color(th.bg), surface = Color(th.surface), onPrimary = Color.White, onSecondary = Color.White,
            onBackground = fg, onSurface = fg, onSurfaceVariant = fg.copy(alpha = 0.7f),
        )) {
        androidx.compose.runtime.CompositionLocalProvider(LocalTh provides th,
            androidx.wear.compose.material.LocalContentColor provides fg) {
            Scaffold(
                modifier = Modifier.background(Color(th.bg)),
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
                askRestart.value?.let { RestartDialog(ui.view.lang, it, accent) }
                msg?.let { Toast(it) }
            }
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
        LaunchedEffect(active) { if (active) try { focus.requestFocus() } catch (e: Exception) {} }
        Box(
            Modifier
                .fillMaxSize()
                .background(Color(LocalTh.current.bg))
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
                .pointerInput(Unit) { detectTapGestures(onTap = { store.add(1) }, onLongPress = { askRestart.value = false }) },
            contentAlignment = Alignment.Center,
        ) {
            val progress = if (z != null && z.target > 0) (z.count.toFloat() / z.target).coerceIn(0f, 1f) else 0f
            if (ui.settings.ring == "beads") Beads(progress, z, accent)
            else CircularProgressIndicator(
                progress = progress,
                modifier = Modifier.fillMaxSize().padding(3.dp),
                startAngle = 0f, endAngle = 360f,
                indicatorColor = accent, trackColor = accent.copy(alpha = 0.18f), strokeWidth = 10.dp,
            )
            val th = LocalTh.current
            val muted = Color(th.text).copy(alpha = 0.65f)
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(z?.name ?: "", color = muted, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(horizontal = 30.dp))
                // counter button follows the watch's screen: a circle on round watches, rounded square otherwise;
                // the target sits inside it under the count
                val round = androidx.compose.ui.platform.LocalConfiguration.current.isScreenRound
                Box(Modifier.padding(vertical = 4.dp).size(118.dp)
                    .background(accent, if (round) CircleShape else RoundedCornerShape(26)), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text("${z?.count ?: 0}", color = Color.White, fontSize = if ((z?.count ?: 0) > 9999) 30.sp else 40.sp, fontWeight = FontWeight.Medium, maxLines = 1)
                        Text(if (z != null && z.target > 0) "/ ${z.target}" else T.s(lang, "free"), color = Color.White.copy(alpha = 0.8f), fontSize = 13.sp, maxLines = 1)
                    }
                }
            }
        }
    }

    /** Prayer-bead ring: 33 beads round the screen, lit up to the progress (count mod 33 without a target). */
    @Composable
    private fun Beads(progress: Float, z: com.fxerkan.zikirci.wear.core.Zikir?, accent: Color) {
        val n = 33
        val lit = if (z == null) 0 else if (z.target > 0) kotlin.math.round(progress * n).toInt()
            else (z.count % n).let { if (it == 0 && z.count > 0) n else it }
        androidx.compose.foundation.Canvas(Modifier.fillMaxSize()) {
            val r = size.minDimension / 2 - 9.dp.toPx(); val c = center; val dot = 5.dp.toPx()
            for (i in 0 until n) {
                val a = Math.toRadians(i * 360.0 / n - 90).toFloat()
                drawCircle(if (i < lit) accent else accent.copy(alpha = 0.18f), dot,
                    androidx.compose.ui.geometry.Offset(c.x + r * kotlin.math.cos(a), c.y + r * kotlin.math.sin(a)))
            }
        }
    }

    @Composable
    private fun RestartDialog(lang: String, done: Boolean, accent: Color) {
        val th = LocalTh.current
        Column(
            Modifier.fillMaxSize().background(Color(th.bg).copy(alpha = 0.97f)).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterVertically),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            if (done) Text(T.s(lang, "restartDone"), color = accent, fontSize = 16.sp, textAlign = TextAlign.Center)
            Text(T.s(lang, "restart"), fontSize = 15.sp, textAlign = TextAlign.Center)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Chip(onClick = { askRestart.value = null }, label = { Text(T.s(lang, "no")) }, colors = ChipDefaults.secondaryChipColors())
                Chip(onClick = { store.reset(); askRestart.value = null }, label = { Text(T.s(lang, "yes")) },
                    colors = ChipDefaults.chipColors(backgroundColor = accent, contentColor = Color.White))
            }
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
                    colors = if (sel) ChipDefaults.chipColors(backgroundColor = accent, contentColor = Color.White) else ChipDefaults.secondaryChipColors(),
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
                    Text("${z.today} · ${z.week}", fontSize = 13.sp, color = Color(LocalTh.current.text).copy(alpha = 0.65f))
                }
            }
            item {
                val t = if (ui.lastSync == 0L) T.s(lang, "never")
                    else T.s(lang, "synced") + " " + DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(ui.lastSync))
                Text(t + if (ui.pending > 0) "\n${ui.pending} ${T.s(lang, "pending")}" else "",
                    fontSize = 11.sp, color = Color(LocalTh.current.text).copy(alpha = 0.5f), textAlign = TextAlign.Center)
            }
        }
    }

    @Composable
    private fun Stat(label: String, n: Int) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text("$n", fontSize = 26.sp, color = Color(LocalTh.current.accent))
            Text(label, fontSize = 11.sp, color = Color(LocalTh.current.text).copy(alpha = 0.6f))
        }
    }

    @Composable
    private fun SettingsPage(ui: WatchUi) {
        val lang = ui.view.lang
        val s = ui.settings
        ScalingLazyColumn(Modifier.fillMaxSize()) {
            item { Text(T.s(lang, "settings"), style = MaterialTheme.typography.title3) }
            item {
                val th = LocalTh.current
                Chip(onClick = { store.updateSettings { it.copy(theme = Themes.next(it.theme)) } },
                    label = { Text(T.s(lang, "theme")) },
                    secondaryLabel = { Text(if (s.theme.isEmpty()) T.s(lang, "followPhone") + " · " + Themes.name(th.id, lang) else Themes.name(th.id, lang)) },
                    icon = { Box(Modifier.size(22.dp).background(Color(th.bg), CircleShape).padding(5.dp).background(Color(th.accent), CircleShape)) },
                    modifier = Modifier.fillMaxWidth(), colors = ChipDefaults.secondaryChipColors())
            }
            item { Toggle(T.s(lang, "tapHaptic"), s.tapHaptic) { v -> store.updateSettings { it.copy(tapHaptic = v) } } }
            item { Toggle(T.s(lang, "milestoneHaptic"), s.milestoneHaptic) { v -> store.updateSettings { it.copy(milestoneHaptic = v) } } }
            item { Toggle(T.s(lang, "crown"), s.crown) { v -> store.updateSettings { it.copy(crown = v) } } }
            item { Toggle(T.s(lang, "buttons"), s.buttons) { v -> store.updateSettings { it.copy(buttons = v) } } }
            item {
                Chip(onClick = { store.updateSettings { it.copy(ring = if (it.ring == "beads") "line" else "beads") } },
                    label = { Text(T.s(lang, "ring")) },
                    secondaryLabel = { Text(T.s(lang, if (s.ring == "beads") "ringBeads" else "ringLine")) },
                    modifier = Modifier.fillMaxWidth(), colors = ChipDefaults.secondaryChipColors())
            }
            item { Toggle(T.s(lang, "keepOn"), s.keepOn) { v -> store.updateSettings { it.copy(keepOn = v) } } }
            item { Chip(onClick = { store.flush(); store.pull() }, label = { Text(T.s(lang, "syncNow")) }, modifier = Modifier.fillMaxWidth(), colors = ChipDefaults.secondaryChipColors()) }
            item { About(lang) }
        }
    }

    /** Logo, localized app name and version at the bottom of Settings. */
    @Composable
    private fun About(lang: String) {
        val th = LocalTh.current
        val version = remember { packageManager.getPackageInfo(packageName, 0).versionName ?: "" }
        Column(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            androidx.compose.foundation.Image(
                painter = androidx.compose.ui.res.painterResource(R.drawable.ic_launcher_foreground), contentDescription = null,
                modifier = Modifier.size(44.dp).background(Color(0xFF161826), CircleShape))
            Text(if (lang == "tr") "Zikirci" else "Dhikrer", fontSize = 14.sp, color = Color(th.text))
            Text("v$version", fontSize = 11.sp, color = Color(th.text).copy(alpha = 0.6f))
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
            Modifier.fillMaxSize().background(Color(LocalTh.current.bg).copy(alpha = 0.97f)).padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterVertically),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(z.name, fontSize = 12.sp, color = Color(LocalTh.current.text).copy(alpha = 0.65f), maxLines = 1, overflow = TextOverflow.Ellipsis)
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
            CompactChip(onClick = close, label = { Text("✓") }, colors = ChipDefaults.chipColors(backgroundColor = accent, contentColor = Color.White))
        }
    }

    @Composable
    private fun Toast(text: String) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.BottomCenter) {
            Text(text, modifier = Modifier.padding(bottom = 26.dp).background(Color(LocalTh.current.surface).copy(alpha = 0.95f)).padding(horizontal = 10.dp, vertical = 4.dp),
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
