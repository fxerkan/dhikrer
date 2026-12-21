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
    private var onDeviceFailed = false
    private var lastOpts = JSONObject()
    private var lastText = ""

    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private val ttsQueue = ArrayList<JSONObject>()

    // downloadable neural voices (prototype, docs/offline-tts.md)
    private val neural by lazy { NeuralTts(act) { emit(it) } }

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
    }

    @JavascriptInterface
    fun speak(json: String) {
        val o = try { JSONObject(json) } catch (e: Exception) { return }
        val vid = o.optString("voice")
        if (vid.startsWith(NeuralTts.PREFIX)) {
            val ph = o.optString("phonemes")
            val id = o.optString("id", "u")
            // a neural voice speaks what the page could phonemize; anything else falls back to the OS voice
            if (ph.isNotEmpty() && neural.find(vid)?.let { neural.installed(it) } == true) {
                neural.speak(vid, ph, o.optDouble("rate", 1.0).toFloat()) { ok ->
                    if (ok) emit(JSONObject().put("kind", "tts").put("type", "done").put("id", id))
                    else { o.remove("voice"); ui { if (tts == null) initTts(); if (ttsReady) speakNow(o) else ttsQueue.add(o) } }
                }
                return
            }
            o.remove("voice")
        }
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
        neural.voicesFor(lang).forEach { v ->
            arr.put(JSONObject().put("id", NeuralTts.PREFIX + v.id).put("name", v.name).put("lang", v.lang)
                .put("quality", "neural").put("network", false).put("installed", neural.installed(v)).put("mb", v.mb))
        }
        voicesFor(lang).forEach { v ->
            arr.put(JSONObject().put("id", v.name).put("name", v.name).put("lang", v.locale.toLanguageTag())
                .put("quality", if (v.quality >= android.speech.tts.Voice.QUALITY_HIGH) "enhanced" else "default")
                .put("network", v.isNetworkConnectionRequired))
        }
        return arr.toString()
    }

    /** Opens the system screen that downloads text-to-speech voices. */
    @JavascriptInterface
    fun installVoices() = ui {
        try { act.startActivity(android.content.Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) {}
    }

    /** Downloads a neural voice; progress comes back as {kind:'dl', type:'progress'|'done'|'error', id, pct}. */
    @JavascriptInterface
    fun downloadVoice(id: String) = neural.download(id)

    @JavascriptInterface
    fun deleteVoice(id: String) = neural.delete(id)

    @JavascriptInterface
    fun stopSpeak() = ui {
        neural.stop()
        ttsQueue.clear()
        tts?.stop()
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
        recognizer?.destroy()
        val useOnDevice = !onDeviceFailed && Build.VERSION.SDK_INT >= 33 &&
            SpeechRecognizer.isOnDeviceRecognitionAvailable(act)
        recognizer = if (useOnDevice && Build.VERSION.SDK_INT >= 33) SpeechRecognizer.createOnDeviceSpeechRecognizer(act)
        else SpeechRecognizer.createSpeechRecognizer(act)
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
        }
        recognizer?.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onEvent(eventType: Int, params: Bundle?) {}

            override fun onPartialResults(b: Bundle?) {
                val t = b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                if (t.isNotBlank()) { lastText = t; stt("partial", t) }
            }

            override fun onResults(b: Bundle?) {
                val t = b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                stt("final", t.ifBlank { lastText })
            }

            override fun onError(error: Int) {
                // on-device model missing for this language -> use the system recognizer
                val langMissing = Build.VERSION.SDK_INT >= 31 &&
                    (error == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED || error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE)
                if (useOnDevice && langMissing) {
                    onDeviceFailed = true
                    startRecognizer(lastOpts)
                    return
                }
                // "no match" / "speech timeout" are normal ends of a quiet session
                if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) stt("end", lastText)
                else stt("error", lastText, error)
            }
        })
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
            web.evaluateJavascript("window.ZKV&&ZKV.engine&&ZKV.engine.stopAll()", null)
            recognizer?.cancel()
            tts?.stop()
            neural.stop()
            act.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    fun release() {
        try { recognizer?.destroy() } catch (_: Exception) {}
        recognizer = null
        try { tts?.shutdown() } catch (_: Exception) {}
        try { neural.release() } catch (_: Exception) {}
        tts = null; ttsReady = false
    }
}
