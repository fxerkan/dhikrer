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
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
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
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.min
import androidx.compose.ui.unit.sp
import android.app.RemoteInput
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.material.Chip
import androidx.wear.compose.material.ChipDefaults
import androidx.wear.compose.material.CircularProgressIndicator
import androidx.wear.compose.material.HorizontalPageIndicator
import androidx.wear.compose.material.LocalTextStyle
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.PageIndicatorState
import androidx.wear.compose.material.PositionIndicator
import androidx.wear.compose.material.Scaffold
import androidx.wear.compose.material.Text
import androidx.wear.compose.material.TimeText
import androidx.wear.compose.material.ToggleChip
import androidx.wear.compose.material.ToggleChipDefaults
import androidx.wear.compose.material.scrollAway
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
        installSplashScreen()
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
                pageIndicator = {
                    if (!editTarget.value && askRestart.value == null) HorizontalPageIndicator(pageIndicatorState = pageState(pager))
                },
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

    /**
     * Every page but the counter: a scrolling list, so text can grow with the system font size
     * (Play Wear quality WO-V1). The time scrolls away with the list instead of covering it, and
     * the scroll bar shows while scrolling (WO-V8). [dialog] = opaque overlay without the time.
     */
    @Composable
    private fun Page(dialog: Boolean = false, content: ScalingLazyListScope.() -> Unit) {
        val list = rememberScalingLazyListState()
        Scaffold(
            modifier = if (dialog) Modifier.background(Color(LocalTh.current.bg)) else Modifier,
            timeText = { if (!dialog) TimeText(Modifier.scrollAway(list)) },
            positionIndicator = { PositionIndicator(list) },
        ) {
            // the bottom strip belongs to the page dots
            ScalingLazyColumn(Modifier.fillMaxSize().padding(bottom = if (dialog) 0.dp else 14.dp), state = list, content = content)
        }
    }

    /** Text for a place that cannot grow (inside the ring): shrinks until it fits, never cut or broken inside a word. */
    @Composable
    private fun FitText(text: String, size: TextUnit, modifier: Modifier = Modifier, color: Color = Color.Unspecified,
                        weight: FontWeight? = null, maxLines: Int = 1) {
        val measurer = rememberTextMeasurer()
        val density = LocalDensity.current
        val style = LocalTextStyle.current.copy(lineHeight = 1.2.em, fontWeight = weight, textAlign = TextAlign.Center)
        BoxWithConstraints(modifier, contentAlignment = Alignment.Center) {
            val width = constraints.maxWidth
            // measured before drawing, so a cut text never shows, not even for one frame
            val fit = remember(text, size, width, density, style) {
                var s = size
                while (s.value > 10f) {
                    val l = measurer.measure(text, style.copy(fontSize = s), maxLines = maxLines, constraints = Constraints(maxWidth = width))
                    val broken = (0 until l.lineCount - 1).any { i ->
                        val c = text[l.getLineEnd(i) - 1]
                        !c.isWhitespace() && !Character.isIdeographic(c.code)
                    }
                    if (!l.hasVisualOverflow && !broken) break
                    s *= 0.92f
                }
                s
            }
            Text(text, color = color, fontSize = fit, style = style, maxLines = maxLines, overflow = TextOverflow.Ellipsis)
        }
    }

    /** Two equal buttons side by side; they get taller, not cut, with a large font. */
    @Composable
    private fun ButtonRow(vararg buttons: Triple<String, Color?, () -> Unit>) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 6.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            for ((label, bg, click) in buttons) Chip(
                onClick = click, modifier = Modifier.weight(1f),
                label = { Text(label, Modifier.fillMaxWidth(), textAlign = TextAlign.Center) },
                contentPadding = PaddingValues(horizontal = 6.dp, vertical = 6.dp),
                colors = if (bg == null) ChipDefaults.secondaryChipColors() else ChipDefaults.chipColors(backgroundColor = bg, contentColor = Color.White),
            )
        }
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
                val conf = androidx.compose.ui.platform.LocalConfiguration.current
                val side = min(118.dp, (minOf(conf.screenWidthDp, conf.screenHeightDp) * 0.52f).dp)
                FitText(z?.name ?: "", 13.sp, Modifier.width(side), color = muted, maxLines = 2)
                // counter button follows the watch's screen: a circle on round watches, rounded square otherwise;
                // the target sits inside it under the count
                val round = conf.isScreenRound
                Box(Modifier.padding(vertical = 4.dp).size(side)
                    .background(accent, if (round) CircleShape else RoundedCornerShape(26)), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        // grows with the system font size up to what the button can hold
                        val big = with(LocalDensity.current) { minOf(40.sp.toPx(), (side * 0.42f).toPx()).toSp() }
                        FitText("${z?.count ?: 0}", big, Modifier.width(side * 0.84f), color = Color.White, weight = FontWeight.Medium)
                        FitText(if (z != null && z.target > 0) "/ ${z.target}" else T.s(lang, "free"), 13.sp, Modifier.width(side * 0.66f), color = Color.White.copy(alpha = 0.8f))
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
        BackHandler { askRestart.value = null }
        Page(dialog = true) {
            item {
                Column(Modifier.padding(horizontal = 16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    if (done) Text(T.s(lang, "restartDone"), color = accent, fontSize = 16.sp, textAlign = TextAlign.Center)
                    Text(T.s(lang, "restart"), fontSize = 15.sp, textAlign = TextAlign.Center)
                }
            }
            item {
                ButtonRow(Triple(T.s(lang, "no"), null) { askRestart.value = null },
                    Triple(T.s(lang, "yes"), accent) { store.reset(); askRestart.value = null })
            }
        }
    }

    @Composable
    private fun ListPage(ui: WatchUi, accent: Color, toCounter: () -> Unit) {
        val lang = ui.view.lang
        Page {
            item { Text(T.s(lang, "dhikrs"), style = MaterialTheme.typography.title3) }
            item {
                val z = ui.view.active
                Chip(onClick = { editTarget.value = true },
                    label = { Text(T.s(lang, "target") + ": " + (if (z != null && z.target > 0) z.target.toString() else T.s(lang, "free"))) },
                    secondaryLabel = { Text(z?.name ?: "") },
                    modifier = Modifier.fillMaxWidth(), colors = ChipDefaults.secondaryChipColors())
            }
            items(ui.view.zikirs.sortedByDescending { it.pinned }) { z ->
                val sel = z.id == ui.view.active?.id
                Chip(
                    onClick = { store.select(z.id); toCounter() },
                    label = { Text(z.name) },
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
        Page {
            item { Text(T.s(lang, "stats"), style = MaterialTheme.typography.title3) }
            item {
                Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Stat(T.s(lang, "today"), zs.sumOf { it.today }, Modifier.weight(1f))
                    Stat(T.s(lang, "week"), zs.sumOf { it.week }, Modifier.weight(1f))
                }
            }
            items(zs.filter { it.week > 0 || it.count > 0 }.sortedByDescending { it.week }) { z ->
                Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(z.name, fontSize = 13.sp, lineHeight = 1.2.em, textAlign = TextAlign.Center)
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
    private fun Stat(label: String, n: Int, modifier: Modifier) {
        Column(modifier, horizontalAlignment = Alignment.CenterHorizontally) {
            FitText("$n", 26.sp, color = Color(LocalTh.current.accent))
            Text(label, fontSize = 11.sp, color = Color(LocalTh.current.text).copy(alpha = 0.6f), textAlign = TextAlign.Center)
        }
    }

    @Composable
    private fun SettingsPage(ui: WatchUi) {
        val lang = ui.view.lang
        val s = ui.settings
        Page {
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
            label = { Text(label) },
            toggleControl = { androidx.wear.compose.material.Icon(imageVector = ToggleChipDefaults.switchIcon(on), contentDescription = null) },
            modifier = Modifier.fillMaxWidth(),
        )
    }

    @Composable
    private fun TargetEditor(ui: WatchUi, accent: Color, close: () -> Unit) {
        val lang = ui.view.lang
        val z = ui.view.active ?: return close()
        BackHandler { close() }
        fun set(n: Int): () -> Unit = { store.setTarget(maxOf(0, n)) }
        Page(dialog = true) {
            item { Text(z.name, Modifier.padding(horizontal = 24.dp), fontSize = 12.sp, color = Color(LocalTh.current.text).copy(alpha = 0.65f), textAlign = TextAlign.Center) }
            item { FitText(if (z.target > 0) "${z.target}" else T.s(lang, "free"), 34.sp, Modifier.padding(horizontal = 16.dp), color = accent) }
            item { ButtonRow(Triple("−1", accent, set(z.target - 1)), Triple("+1", accent, set(z.target + 1))) }
            item { ButtonRow(Triple("−10", accent, set(z.target - 10)), Triple("+10", accent, set(z.target + 10))) }
            item { ButtonRow(Triple("33", null, set(33)), Triple("99", null, set(99))) }
            item { ButtonRow(Triple("100", null, set(100)), Triple("1000", null, set(1000))) }
            item { ButtonRow(Triple("∞", null, set(0)), Triple("✓", accent, close)) }
        }
    }

    @Composable
    private fun Toast(text: String) {
        // centered: the bottom of a round screen is too narrow for a long message
        Box(Modifier.fillMaxSize().padding(horizontal = 18.dp), contentAlignment = Alignment.Center) {
            Text(text, modifier = Modifier.background(Color(LocalTh.current.surface), RoundedCornerShape(16.dp)).padding(horizontal = 12.dp, vertical = 8.dp),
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
