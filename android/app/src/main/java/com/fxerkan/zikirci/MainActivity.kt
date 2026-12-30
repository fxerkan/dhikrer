package com.fxerkan.zikirci

import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.view.KeyEvent
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import java.io.File
import java.lang.ref.WeakReference

class MainActivity : AppCompatActivity() {

    private lateinit var web: WebView
    private lateinit var voice: VoiceBridge
    private var offlineTts: OfflineTts? = null
    private var loaded = false
    private var resumed = false           // between onResume/onPause
    private var leftForegroundAt = 0L     // elapsedRealtime() of last onPause

    // When the screen turns off while the app is the foreground activity, spin up the
    // volume-key service so counting continues on the lock screen. Registered for the
    // whole activity lifetime. ACTION_SCREEN_OFF must be a runtime (not manifest) receiver.
    // Gate: only start if we were foreground at lock time. Pressing power fires onPause
    // and ACTION_SCREEN_OFF at ~the same moment in an unspecified order, so accept EITHER
    // "still resumed" OR "just paused (<5s ago)"; a home-pressed app fails both → no start.
    private val screenOff = object : BroadcastReceiver() {
        override fun onReceive(c: Context?, i: Intent?) {
            val recentlyForeground = resumed ||
                android.os.SystemClock.elapsedRealtime() - leftForegroundAt < 5000
            if (recentlyForeground && CounterRepo.volumeKeysEnabled(this@MainActivity)) {
                VolumeKeyService.start(this@MainActivity)
            }
        }
    }

    companion object {
        private const val BACKUP_FILE = "zikir_backup.json"
        private var ref: WeakReference<MainActivity>? = null
        /** True when a live Activity can apply taps directly into the web app. */
        fun isAlive(): Boolean = ref?.get()?.loaded == true
        /** Apply n real taps in the running web app (fires haptics/milestones/persist). */
        fun applyTaps(n: Int) {
            val a = ref?.get() ?: return
            a.runOnUiThread { if (a.loaded) a.web.evaluateJavascript("window.__zikirTap($n)", null) }
        }
        /** Ask the web app to take the ops a watch sent (see WearSync, assets/app/sync.js). */
        fun pullWatchOps() {
            val a = ref?.get() ?: return
            a.runOnUiThread { if (a.loaded) a.web.evaluateJavascript("window.ZKV&&ZKV.sync&&ZKV.sync.pullPending()", null) }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private var insets = intArrayOf(0, 0, 0, 0) // top, bottom, left, right (px)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        ref = WeakReference(this)
        Notifications.ensureChannel(this)
        androidx.core.content.ContextCompat.registerReceiver(
            this, screenOff, IntentFilter(Intent.ACTION_SCREEN_OFF),
            androidx.core.content.ContextCompat.RECEIVER_NOT_EXPORTED
        )
        // targetSdk 35 draws edge-to-edge; we forward the system-bar insets to the
        // web layout (as CSS vars) so the header/nav stay inside the safe area.
        WindowCompat.setDecorFitsSystemWindows(window, false)

        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        web = WebView(this)
        web.setBackgroundColor(0xFF161826.toInt())
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            useWideViewPort = true
            loadWithOverviewMode = true
        }
        // The app controls its own light/dark palette (10 themes). Stop WebView
        // from auto-inverting colors by system dark mode (that broke dark themes).
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(web.settings, false)
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView, request: WebResourceRequest
            ): WebResourceResponse? = loader.shouldInterceptRequest(request.url)

            // Open external links (e.g. @FXerkan) in the system browser, not in-app.
            override fun shouldOverrideUrlLoading(
                view: WebView, request: WebResourceRequest
            ): Boolean {
                val url = request.url
                if (url.host == "appassets.androidplatform.net") return false
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, url).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    })
                    true
                } catch (e: Exception) { true }
            }

            override fun onPageFinished(view: WebView, url: String) {
                loaded = true
                pushInsets()
                reconcilePending()
            }
        }
        web.addJavascriptInterface(Bridge(), "ZikirNative")
        // Voice control: speech recognition, text-to-speech and the microphone for
        // in-page sample matching / clap detection (see VoiceBridge, assets/app/voice).
        voice = VoiceBridge(this, web)
        web.addJavascriptInterface(voice, "ZikirVoice")
        // Watch sync (Wear OS): snapshot out, watch counts in (see WearSync).
        web.addJavascriptInterface(WearBridge(this), "ZikirWear")
        // Huawei watches: only in builds made with huawei.properties (see huawei/watch/README.md).
        try {
            Class.forName("com.fxerkan.zikirci.HuaweiLink").getMethod("start", android.content.Context::class.java)
                .invoke(null, applicationContext)
        } catch (e: Exception) { /* not a Huawei build */ }
        // downloadable neural voices for recitation (OfflineTts, assets/app/voice/tts-gallery.js)
        offlineTts = OfflineTts(this, web).also { web.addJavascriptInterface(it, "ZikirTts") }
        web.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread { voice.onWebPermission(request) }
            }
        }
        setContentView(web)

        ViewCompat.setOnApplyWindowInsetsListener(web) { _, wi ->
            val b = wi.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            insets = intArrayOf(b.top, b.bottom, b.left, b.right)
            pushInsets()
            wi
        }
        // Force a fresh insets dispatch: the listener above is attached after the
        // window's first dispatch on some devices (e.g. API 35+ emulators), so it
        // never fires and --zk-sat stays 0 → header overlaps the status bar.
        ViewCompat.requestApplyInsets(web)

        // immersive-ish: draw behind system bars handled by theme; keep simple
        web.loadUrl("https://appassets.androidplatform.net/assets/app/app.html")

        // ask for notification permission (reminders) on Android 13+
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) !=
            android.content.pm.PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), 1)
        }
    }

    private fun pushInsets() {
        if (!loaded) return
        val d = resources.displayMetrics.density
        fun px(v: Int) = (v / d)
        web.evaluateJavascript(
            "var s=document.documentElement.style;" +
                "s.setProperty('--zk-sat','${px(insets[0])}px');" +
                "s.setProperty('--zk-sab','${px(insets[1])}px');" +
                "s.setProperty('--zk-sal','${px(insets[2])}px');" +
                "s.setProperty('--zk-sar','${px(insets[3])}px');", null
        )
    }

    private fun reconcilePending() {
        val d = CounterRepo.pendingDelta(this)
        if (d > 0 && loaded) {
            web.evaluateJavascript("window.__zikirApplyPending($d)", null)
            CounterRepo.clearPending(this)
        }
    }

    override fun onResume() {
        super.onResume()
        resumed = true
        reconcilePending()
        // Screen is on and we're foreground → onKeyDown handles counting. Tear down
        // any screen-off service (and its lock-screen media control / notification).
        VolumeKeyService.stop(this)
        WearSync.refresh(applicationContext) // the watch may have come into range meanwhile
        if (::voice.isInitialized) voice.resume()
    }

    override fun onPause() {
        resumed = false
        if (::voice.isInitialized) voice.pause()
        leftForegroundAt = android.os.SystemClock.elapsedRealtime()
        super.onPause()
    }

    override fun onDestroy() {
        try { unregisterReceiver(screenOff) } catch (e: Exception) {}
        if (::voice.isInitialized) voice.release()
        offlineTts?.release()
        super.onDestroy()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == VoiceBridge.REQ_MIC && ::voice.isInitialized) {
            voice.onPermissionResult(grantResults.firstOrNull() == android.content.pm.PackageManager.PERMISSION_GRANTED)
        }
    }

    // Volume keys while app is focused (screen on) -> count.
    override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean {
        if ((keyCode == KeyEvent.KEYCODE_VOLUME_UP || keyCode == KeyEvent.KEYCODE_VOLUME_DOWN) &&
            CounterRepo.volumeKeysEnabled(this) && loaded
        ) {
            applyTaps(1)
            return true
        }
        return super.onKeyDown(keyCode, event)
    }

    /** Called by the web app on every state change. */
    inner class Bridge {
        @JavascriptInterface
        fun onState(json: String) {
            CounterRepo.saveFromWeb(this@MainActivity, json)
            ZikirWidget.refresh(this@MainActivity)
            ReminderScheduler.sync(this@MainActivity)
            // The volume-key service is started on screen-off (see screenOff receiver),
            // not here — so no media control / notification appears during normal use.
            if (!CounterRepo.volumeKeysEnabled(this@MainActivity)) VolumeKeyService.stop(this@MainActivity)
            // match system-bar icon color to the active theme (light icons on dark)
            val dark = try { org.json.JSONObject(json).optBoolean("dark", true) } catch (e: Exception) { true }
            runOnUiThread {
                val c = WindowInsetsControllerCompat(window, web)
                c.isAppearanceLightStatusBars = !dark
                c.isAppearanceLightNavigationBars = !dark
            }
        }

        /** Reliable haptics — navigator.vibrate is unreliable in WebView, so the
         *  web app's vibrate() is shimmed to call this. pattern = JSON number or
         *  array of ms (Web Vibration API semantics: [on,off,on,...]). */
        @JavascriptInterface
        fun vibrate(pattern: String) {
            val vib = getSystemService(Vibrator::class.java) ?: return
            if (!vib.hasVibrator()) return
            try {
                val trimmed = pattern.trim()
                val timings: LongArray = if (trimmed.startsWith("[")) {
                    val arr = JSONArray(trimmed)
                    LongArray(arr.length()) { arr.optLong(it) }
                } else {
                    longArrayOf(trimmed.toDoubleOrNull()?.toLong() ?: return)
                }
                if (timings.isEmpty() || timings.all { it <= 0 }) return
                if (timings.size == 1) {
                    vib.vibrate(VibrationEffect.createOneShot(timings[0].coerceAtLeast(1), VibrationEffect.DEFAULT_AMPLITUDE))
                } else {
                    vib.vibrate(VibrationEffect.createWaveform(timings, -1))
                }
            } catch (e: Exception) { /* ignore malformed pattern */ }
        }

        /** Durable backup of the FULL web state (localStorage 'zikirci-v1'):
         *  written to filesDir so it survives WebView storage eviction, and is
         *  included in Android Auto Backup (reinstall / device migration).
         *  localStorage already survives app updates; this is the extra safety net. */
        @JavascriptInterface
        fun backup(json: String) {
            try { File(filesDir, BACKUP_FILE).writeText(json) } catch (e: Exception) { /* best effort */ }
        }

        /** Returns the last full-state backup, or "" if none. The web app restores
         *  from this only when its own localStorage is empty (see gen_app.mjs). */
        /** New-version reminder (update.js): asks Google Play whether a newer version is
         *  live and answers with ZKUpdate.play(available, versionCode). Builds not installed
         *  from Play get a failure or "not available", so they never show the reminder. */
        @JavascriptInterface
        fun checkUpdate() {
            runOnUiThread {
                val answer = { ok: Boolean, code: Int -> web.evaluateJavascript("window.ZKUpdate&&ZKUpdate.play($ok,$code)", null) }
                try {
                    com.google.android.play.core.appupdate.AppUpdateManagerFactory.create(this@MainActivity).appUpdateInfo
                        .addOnSuccessListener { i ->
                            val ok = i.updateAvailability() == com.google.android.play.core.install.model.UpdateAvailability.UPDATE_AVAILABLE
                            answer(ok, i.availableVersionCode())
                        }
                        .addOnFailureListener { answer(false, 0) }
                } catch (e: Exception) { answer(false, 0) }
            }
        }

        /** Google Play's in-app rating sheet (review.js decides when). Google limits how often it
         *  appears and does not say whether it did; off Play nothing happens. */
        @JavascriptInterface
        fun askReview() {
            runOnUiThread {
                try {
                    val m = com.google.android.play.core.review.ReviewManagerFactory.create(this@MainActivity)
                    m.requestReviewFlow().addOnSuccessListener { info ->
                        if (!isFinishing && resumed) m.launchReviewFlow(this@MainActivity, info)
                    }
                } catch (e: Exception) { /* no Play services */ }
            }
        }

        /** "Share the app" in Settings: the system share sheet. */
        @JavascriptInterface
        fun share(text: String) {
            runOnUiThread {
                try {
                    startActivity(android.content.Intent.createChooser(
                        android.content.Intent(android.content.Intent.ACTION_SEND).setType("text/plain")
                            .putExtra(android.content.Intent.EXTRA_TEXT, text), null))
                } catch (e: Exception) { /* nothing to share with */ }
            }
        }

        @JavascriptInterface
        fun restore(): String =
            try { File(filesDir, BACKUP_FILE).let { if (it.exists()) it.readText() else "" } }
            catch (e: Exception) { "" }
    }
}
