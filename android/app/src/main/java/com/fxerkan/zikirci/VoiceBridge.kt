package com.fxerkan.zikirci

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebView
import org.json.JSONObject
import java.util.Locale

/**
 * Voice features for the web UI (assets/app/voice), exposed as `window.ZikirVoice`.
 *
 *  - Speech recognition (Android SpeechRecognizer). On-device recognition is used
 *    when the phone has it for the language, otherwise the system recognizer.
 *    Each session ends after a pause; the web side restarts it for continuous use.
 *  - Text-to-speech (Android TextToSpeech) for reciting dhikrs and announcements.
 *  - Microphone permission, also granted to the WebView for getUserMedia (used for
 *    the user's own recorded samples and clap/snap detection, processed in-page).
 *
 * Results go back as window.ZKV.native._evt("<json>") with kind stt / tts / perm.
 * Nothing is recorded or sent anywhere by this class; audio stays with the
 * system recognizer and the page.
 */
class VoiceBridge(private val act: MainActivity, private val web: WebView) {

    companion object {
        const val REQ_MIC = 42
    }

    private var recognizer: SpeechRecognizer? = null
    private var recognizerOnDevice = false
    private var busyInRow = 0
    private var cancelledAt = 0L
    private var onDeviceFailed = false
    private var lastOpts = JSONObject()
    /** The background wake-word listener restarts the recogniser over and over; its start
     *  beep (system / notification sound) is muted while it runs. */
    private var muted = false
    private fun quiet(on: Boolean) {
        if (on == muted) return
        val am = act.getSystemService(android.media.AudioManager::class.java) ?: return
        val dir = if (on) android.media.AudioManager.ADJUST_MUTE else android.media.AudioManager.ADJUST_UNMUTE
        try {
            for (st in intArrayOf(android.media.AudioManager.STREAM_SYSTEM, android.media.AudioManager.STREAM_NOTIFICATION))
                am.adjustStreamVolume(st, dir, 0)
            muted = on
        } catch (_: Exception) {}
    }
    private var lastText = ""

    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private val ttsQueue = ArrayList<JSONObject>()

    private var pendingWebPerm: PermissionRequest? = null
    // the system permission dialog pauses the activity; don't treat that as leaving
    private var askingPermission = false

    // ---------------------------------------------------------------- helpers
    private fun ui(block: () -> Unit) = act.runOnUiThread { try { block() } catch (_: Exception) {} }

    private fun emit(o: JSONObject) {
        val js = "window.ZKV&&ZKV.native&&ZKV.native._evt(" + JSONObject.quote(o.toString()) + ")"
        ui { web.evaluateJavascript(js, null) }
    }

    private fun stt(type: String, text: String = "", error: Int? = null) {
        val o = JSONObject().put("kind", "stt").put("type", type).put("text", text)
        if (error != null) o.put("error", error)
        emit(o)
    }

    fun hasMicPermission(): Boolean =
        act.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

    /** Called from MainActivity.onRequestPermissionsResult. */
    fun onPermissionResult(granted: Boolean) {
        askingPermission = false
        pendingWebPerm?.let { req ->
            if (granted) req.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) else req.deny()
        }
        pendingWebPerm = null
        emit(JSONObject().put("kind", "perm").put("granted", granted))
    }

    /** WebChromeClient.onPermissionRequest: getUserMedia({audio}) from our own page. */
    fun onWebPermission(req: PermissionRequest) {
        val wantsAudio = req.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
        val ours = req.origin?.host == "appassets.androidplatform.net"
        if (!wantsAudio || !ours) { req.deny(); return }
        if (hasMicPermission()) { req.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)); return }
        pendingWebPerm = req
        askingPermission = true
        act.requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQ_MIC)
    }

    // ---------------------------------------------------------------- JS API
    @JavascriptInterface
    fun sttAvailable(): Boolean = SpeechRecognizer.isRecognitionAvailable(act)

    @JavascriptInterface
    fun hasMic(): Boolean = hasMicPermission()

    @JavascriptInterface
    fun requestMic() {
        if (hasMicPermission()) { onPermissionResult(true); return }
        askingPermission = true
        ui { act.requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQ_MIC) }
    }

    @JavascriptInterface
    fun sttStart(json: String) {
        val o = try { JSONObject(json) } catch (e: Exception) { JSONObject() }
        lastOpts = o
        if (!hasMicPermission()) { stt("error", "", -1); return }
        ui { startRecognizer(o) }
    }

    @JavascriptInterface
    fun sttStop() = ui {
        recognizer?.stopListening()
        quiet(false)
    }

    @JavascriptInterface
    fun speak(json: String) {
        val o = try { JSONObject(json) } catch (e: Exception) { return }
        ui {
            if (tts == null) initTts()
            if (ttsReady) speakNow(o) else ttsQueue.add(o)
        }
    }

    /** Installed offline voices for a language, best first, as JSON:
     *  [{id, name, lang, quality, network}]. Empty until the engine is ready. */
    @JavascriptInterface
    fun voices(lang: String): String {
        val t = tts
        if (t == null || !ttsReady) { ui { if (tts == null) initTts() }; return "[]" }
        val arr = org.json.JSONArray()
        voicesFor(lang).forEach { v ->
            arr.put(JSONObject().put("id", v.name).put("name", v.name).put("lang", v.locale.toLanguageTag())
                .put("quality", if (v.quality >= android.speech.tts.Voice.QUALITY_HIGH) "enhanced" else "default")
                .put("network", v.isNetworkConnectionRequired))
        }
        return arr.toString()
    }

    // ---------------------------------------------------------------- on-device AI
    private fun ai(o: JSONObject) = emit(o.put("kind", "ai"))

    @JavascriptInterface
    fun aiStatus(id: String) { DeviceAi.status { ai(JSONObject().put("id", id).put("status", it)) } }

    @JavascriptInterface
    fun aiPrepare(id: String) { DeviceAi.prepare { ai(JSONObject().put("id", id).put("status", it)) } }

    @JavascriptInterface
    fun aiRewrite(id: String, prompt: String) { DeviceAi.rewrite(prompt) { ai(JSONObject().put("id", id).put("text", it ?: JSONObject.NULL)) } }

    /** Opens the system screen that downloads text-to-speech voices. */
    @JavascriptInterface
    fun installVoices() = ui {
        try { act.startActivity(android.content.Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) {}
    }

    @JavascriptInterface
    fun stopSpeak() = ui {
        ttsQueue.clear()
        tts?.stop()
    }

    // ---------------------------------------------------------------- headset
    private var media: android.media.session.MediaSession? = null

    /** Headset play/pause button controls the voice features while they are in use. */
    @JavascriptInterface
    fun mediaButtons(on: Boolean) = ui {
        if (!on) { media?.isActive = false; return@ui }
        val m = media ?: android.media.session.MediaSession(act, "ZikirciVoice").also { ms ->
            ms.setCallback(object : android.media.session.MediaSession.Callback() {
                override fun onMediaButtonEvent(i: Intent): Boolean {
                    val k = if (Build.VERSION.SDK_INT >= 33) i.getParcelableExtra(Intent.EXTRA_KEY_EVENT, android.view.KeyEvent::class.java)
                        else @Suppress("DEPRECATION") i.getParcelableExtra<android.view.KeyEvent>(Intent.EXTRA_KEY_EVENT)
                    if (k?.action == android.view.KeyEvent.ACTION_DOWN && k.repeatCount == 0)
                        web.evaluateJavascript("window.ZKV&&ZKV.ui&&ZKV.ui.headset()", null)
                    return true
                }
            })
            ms.setPlaybackState(android.media.session.PlaybackState.Builder()
                .setActions(android.media.session.PlaybackState.ACTION_PLAY_PAUSE or android.media.session.PlaybackState.ACTION_PLAY or android.media.session.PlaybackState.ACTION_PAUSE)
                .setState(android.media.session.PlaybackState.STATE_PLAYING, 0, 1f).build())
            media = ms
        }
        m.isActive = true
    }

    /** A Bluetooth headset's microphone for speech recognition (Android 12+), else the phone's. */
    private fun useHeadsetMic(on: Boolean) {
        if (Build.VERSION.SDK_INT < 31) return
        val am = act.getSystemService(android.media.AudioManager::class.java) ?: return
        try {
            if (!on) { am.clearCommunicationDevice(); return }
            val dev = am.availableCommunicationDevices.firstOrNull {
                it.type == android.media.AudioDeviceInfo.TYPE_BLUETOOTH_SCO || it.type == android.media.AudioDeviceInfo.TYPE_BLE_HEADSET
            } ?: return
            am.setCommunicationDevice(dev)
        } catch (_: Exception) {}
    }

    @JavascriptInterface
    fun keepAwake(on: Boolean) = ui {
        if (on) act.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else act.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    @JavascriptInterface
    fun closeApp() = ui {
        release()
        act.finishAndRemoveTask()
    }

    // ---------------------------------------------------------------- recognition
    private fun startRecognizer(o: JSONObject) {
        quiet(o.optBoolean("quiet"))
        val useOnDevice = !onDeviceFailed && o.optBoolean("offline", true) && Build.VERSION.SDK_INT >= 33 &&
            SpeechRecognizer.isOnDeviceRecognitionAvailable(act)
        // Reuse the recogniser of the same kind: destroying it and creating a new one right away
        // made Pixel's on-device service answer ERROR_SERVER_DISCONNECTED (11) / RECOGNIZER_BUSY (8)
        // on every restart, so the wake word stopped listening after its first session.
        if (recognizer == null || recognizerOnDevice != useOnDevice) {
            recognizer?.destroy()
            recognizer = if (useOnDevice && Build.VERSION.SDK_INT >= 33) SpeechRecognizer.createOnDeviceSpeechRecognizer(act)
            else SpeechRecognizer.createSpeechRecognizer(act)
            recognizerOnDevice = useOnDevice
        } else { recognizer?.cancel(); cancelledAt = android.os.SystemClock.elapsedRealtime() }
        lastText = ""
        val lang = o.optString("lang", "tr-TR")
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
            putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            if (o.optBoolean("continuous")) {
                // let a dhikr session run through short breaths between repetitions
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 4000L)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 3000L)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 15000L)
            }
            // wake word: ONE long segmented session (Android 13+): results arrive per pause,
            // the mic stays open instead of being closed and reopened every few seconds
            if (o.optBoolean("segmented") && Build.VERSION.SDK_INT >= 33) {
                putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 10 * 60 * 1000L)
            }
            // the user may prefer server recognition (more accurate) over the on-device one
            if (o.has("offline")) putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, o.optBoolean("offline"))
            // a spoken command: give the user time to think, end ~2.5 s after they stop
            val silence = o.optLong("silenceMs", 0L)
            if (silence > 0) {
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, silence)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, silence)
            }
        }
        recognizer?.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onEvent(eventType: Int, params: Bundle?) {}

            override fun onPartialResults(b: Bundle?) {
                busyInRow = 0
                val t = b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                if (t.isNotBlank()) { lastText = t; stt("partial", t) }
            }

            override fun onSegmentResults(b: Bundle) {
                val t = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                if (t.isNotBlank()) stt("segment", t)
            }
            override fun onEndOfSegmentedSession() { stt("end", "") }

            override fun onResults(b: Bundle?) {
                val t = b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                stt("final", t.ifBlank { lastText })
            }

            override fun onError(error: Int) {
                // cancel() of the previous session reports ERROR_CLIENT to the listener set right after it:
                // that is not this session's error
                if (error == SpeechRecognizer.ERROR_CLIENT && android.os.SystemClock.elapsedRealtime() - cancelledAt < 600) return
                // on-device model missing for this language -> use the system recognizer
                val langMissing = Build.VERSION.SDK_INT >= 31 &&
                    (error == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED || error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE)
                if (useOnDevice && langMissing) {
                    onDeviceFailed = true
                    recognizer?.destroy(); recognizer = null
                    startRecognizer(lastOpts)
                    return
                }
                // Pixel's on-device recogniser can get stuck answering RECOGNIZER_BUSY (seen after the
                // app was reinstalled mid-session): after 3 in a row use the system (server) recogniser
                if (useOnDevice && error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY && ++busyInRow >= 3) {
                    onDeviceFailed = true; busyInRow = 0
                    recognizer?.destroy(); recognizer = null
                    startRecognizer(lastOpts)
                    return
                }
                // "no match" / "speech timeout" are normal ends of a quiet session
                if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) stt("end", lastText)
                else stt("error", lastText, error)
            }
        })
        useHeadsetMic(true)
        try { recognizer?.startListening(intent) } catch (e: Exception) { stt("error", "", -2) }
    }

    // ---------------------------------------------------------------- speech
    private fun initTts() {
        tts = TextToSpeech(act) { status ->
            ttsReady = status == TextToSpeech.SUCCESS
            if (!ttsReady) {
                ttsQueue.forEach { emit(JSONObject().put("kind", "tts").put("type", "error").put("id", it.optString("id"))) }
                ttsQueue.clear(); tts = null; return@TextToSpeech
            }
            tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(id: String?) {}
                override fun onDone(id: String?) { emit(JSONObject().put("kind", "tts").put("type", "done").put("id", id)) }
                override fun onStop(id: String?, interrupted: Boolean) { emit(JSONObject().put("kind", "tts").put("type", "done").put("id", id)) }
                @Deprecated("Deprecated in Java")
                override fun onError(id: String?) { emit(JSONObject().put("kind", "tts").put("type", "error").put("id", id)) }
            })
            val q = ArrayList(ttsQueue); ttsQueue.clear()
            q.forEach { speakNow(it) }
        }
    }

    private fun voicesFor(lang: String): List<android.speech.tts.Voice> {
        val want = Locale.forLanguageTag(lang)
        val all = (tts?.voices ?: emptySet()).filter { !it.features.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) }
        val exact = all.filter { it.locale.language == want.language && (want.country.isEmpty() || it.locale.country == want.country) }
        val same = exact.ifEmpty { all.filter { it.locale.language == want.language } }
        // offline first (works without internet), then quality
        return same.sortedWith(compareBy<android.speech.tts.Voice> { it.isNetworkConnectionRequired }.thenByDescending { it.quality })
    }
    private fun bestVoice(lang: String) = voicesFor(lang).firstOrNull()

    private fun speakNow(o: JSONObject) {
        val t = tts ?: return
        val id = o.optString("id", "u")
        val lang = o.optString("lang", "tr-TR")
        val loc = Locale.forLanguageTag(lang)
        // a chosen voice wins; otherwise the best installed voice of that language.
        // Never fall back to the phone's own language: say which voice is missing instead.
        val chosen = o.optString("voice").takeIf { it.isNotEmpty() }?.let { n -> t.voices?.firstOrNull { it.name == n } }
        val ok = if (chosen != null) t.setVoice(chosen) == TextToSpeech.SUCCESS else {
            val r = t.setLanguage(loc)
            r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED &&
                (bestVoice(lang)?.let { t.setVoice(it) } ?: TextToSpeech.SUCCESS) == TextToSpeech.SUCCESS
        }
        if (!ok) {
            emit(JSONObject().put("kind", "tts").put("type", "error").put("id", id).put("error", "noVoice").put("lang", lang))
            return
        }
        t.setSpeechRate(o.optDouble("rate", 1.0).toFloat().coerceIn(0.3f, 3f))
        t.setPitch(o.optDouble("pitch", 1.0).toFloat().coerceIn(0.5f, 2f))
        t.speak(o.optString("text"), TextToSpeech.QUEUE_ADD, null, id)
    }

    // ---------------------------------------------------------------- lifecycle
    /** Stop listening and speaking when the app leaves the screen. */
    fun pause() {
        if (askingPermission) return
        ui {
            web.evaluateJavascript("window.ZKV&&ZKV.engine&&(ZKV.engine.stopAll(),ZKV.engine.stopWake())", null)
            recognizer?.cancel()
            quiet(false)
            tts?.stop()
            act.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    /** Back in front: the wake word listens again if the user turned it on. */
    fun resume() = ui {
        web.evaluateJavascript("window.ZKV&&ZKV.engine&&ZKV.engine.cfg.commands.wake&&ZKV.engine.startWake()", null)
    }

    fun release() {
        quiet(false)
        useHeadsetMic(false)
        try { media?.release() } catch (_: Exception) {}
        try { recognizer?.destroy() } catch (_: Exception) {}
        recognizer = null; recognizerOnDevice = false
        try { tts?.shutdown() } catch (_: Exception) {}
        tts = null; ttsReady = false
    }
}
