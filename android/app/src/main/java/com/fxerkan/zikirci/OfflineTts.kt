package com.fxerkan.zikirci

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.k2fsa.sherpa.onnx.GenerationConfig
import com.k2fsa.sherpa.onnx.OfflineTts as Sherpa
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/**
 * Downloadable offline neural voices (Piper/VITS through sherpa-onnx), exposed as
 * `window.ZikirTts`. The catalogue, previews and phonemes live in the page
 * (assets/app/voice/tts-gallery.js, g2p.js); this class only fetches files, keeps them in
 * filesDir/tts/<id>/, and speaks phonemes. Events: window.ZKV.tts._evt({kind:'dl'|'tts', ...}).
 * The only network traffic is a download the user started; nothing is uploaded.
 */
class OfflineTts(private val ctx: Context, private val web: WebView) {

    private val root = File(ctx.filesDir, "tts")
    private val worker = Executors.newSingleThreadExecutor()
    private val net = Executors.newFixedThreadPool(2)
    private val cancelled = ConcurrentHashMap.newKeySet<String>()
    private var loaded: String? = null
    private var engine: Sherpa? = null
    @Volatile private var track: AudioTrack? = null
    @Volatile private var gen = 0               // bumped by stop(): drops queued / playing speech

    private val available: Boolean by lazy {
        try { System.loadLibrary("sherpa-onnx-jni"); true } catch (_: Throwable) { false }
    }

    private fun emit(o: JSONObject) {
        val js = "window.ZKV&&ZKV.tts&&ZKV.tts._evt(" + JSONObject.quote(o.toString()) + ")"
        web.post { web.evaluateJavascript(js, null) }
    }

    private fun safe(id: String) = id.replace(Regex("[^A-Za-z0-9_.-]"), "_")
    private fun dir(id: String) = File(root, safe(id))

    @JavascriptInterface
    fun available(): Boolean = available

    /** Installed voices as JSON: [{id, bytes}]. A voice is installed once its manifest is written. */
    @JavascriptInterface
    fun installed(): String {
        val arr = JSONArray()
        root.listFiles()?.forEach { d ->
            val m = File(d, "manifest.json")
            if (m.exists()) {
                val id = try { JSONObject(m.readText()).getString("id") } catch (_: Exception) { return@forEach }
                arr.put(JSONObject().put("id", id).put("bytes", d.listFiles()?.sumOf { it.length() } ?: 0L))
            }
        }
        return arr.toString()
    }

    /** {id, base, model, files:[{name,size}]}. Resumes a partial download (HTTP Range); progress → 'dl' events. */
    @JavascriptInterface
    fun download(json: String) {
        val o = try { JSONObject(json) } catch (_: Exception) { return }
        val id = o.optString("id")
        cancelled.remove(id)
        net.execute {
            val d = dir(id).apply { mkdirs() }
            try {
                val files = o.getJSONArray("files")
                val total = (0 until files.length()).sumOf { files.getJSONObject(it).optLong("size") }
                var before = 0L
                for (i in 0 until files.length()) {
                    val f = files.getJSONObject(i)
                    val name = File(f.getString("name")).name
                    val size = f.optLong("size")
                    val out = File(d, name)
                    if (!out.exists()) fetch(o.getString("base") + name, File(d, "$name.part"), size, id) { got -> before + got to total }
                        .let { part -> if (!part.renameTo(out)) throw IllegalStateException("rename") }
                    before += out.length()
                }
                File(d, "manifest.json").writeText(o.toString())
                emit(evt("dl", "done", id))
            } catch (e: Exception) {
                emit(evt("dl", if (id in cancelled) "cancelled" else "error", id).put("error", e.message ?: "download failed"))
            }
        }
    }

    private fun fetch(url: String, part: File, size: Long, id: String, progress: (Long) -> Pair<Long, Long>): File {
        var have = if (part.exists()) part.length() else 0L
        val c = URL(url).openConnection() as HttpURLConnection     // HF redirects to its CDN (https → https)
        c.connectTimeout = 15000; c.readTimeout = 30000
        if (have > 0) c.setRequestProperty("Range", "bytes=$have-")
        val code = c.responseCode
        if (code == 200) have = 0L else if (code != 206) throw IllegalStateException("HTTP $code")
        RandomAccessFile(part, "rw").use { raf ->
            raf.setLength(have); raf.seek(have)
            c.inputStream.use { inp ->
                val buf = ByteArray(1 shl 16)
                var lastPct = -1
                while (true) {
                    if (id in cancelled) throw IllegalStateException("cancelled")
                    val n = inp.read(buf); if (n < 0) break
                    raf.write(buf, 0, n); have += n
                    val (done, total) = progress(have)
                    val pct = if (total > 0) (done * 100 / total).toInt() else 0
                    if (pct != lastPct) { lastPct = pct; emit(evt("dl", "progress", id).put("pct", pct).put("done", done)) }
                }
            }
        }
        if (size > 0 && part.length() != size) throw IllegalStateException("incomplete download")
        return part
    }

    @JavascriptInterface
    fun cancel(id: String) { cancelled.add(id) }

    @JavascriptInterface
    fun remove(id: String) {
        cancelled.add(id)
        worker.execute {
            if (loaded == id) { engine?.release(); engine = null; loaded = null }
            dir(id).deleteRecursively()
            emit(evt("dl", "removed", id))
        }
    }

    /** {voice, phonemes, rate, uid}: speaks phonemes (IPA, from voice/g2p.js); ends with a 'tts' done/error event. */
    @JavascriptInterface
    fun speak(json: String) {
        val o = try { JSONObject(json) } catch (_: Exception) { return }
        val uid = o.optString("uid")
        val my = gen
        worker.execute {
            if (my != gen) { emit(evt("tts", "done", uid)); return@execute }
            try {
                val tts = load(o.getString("voice"))
                val cps = o.getString("phonemes").codePoints().toArray()
                val audio = tts.generateWithConfig("", GenerationConfig(speed = o.optDouble("rate", 1.0).toFloat().coerceIn(0.5f, 2f), phonemeCodepoints = arrayOf(cps)))
                if (my == gen) play(audio.samples, audio.sampleRate, my)
                emit(evt("tts", "done", uid))
            } catch (e: Throwable) {
                emit(evt("tts", "error", uid).put("error", e.message ?: "tts failed"))
            }
        }
    }

    private fun load(id: String): Sherpa {
        engine?.let { if (loaded == id) return it }
        if (!available) throw IllegalStateException("no native library")
        engine?.release(); engine = null; loaded = null
        val d = dir(id)
        val model = JSONObject(File(d, "manifest.json").readText()).getString("model")
        val cfg = OfflineTtsConfig(model = OfflineTtsModelConfig(
            vits = OfflineTtsVitsModelConfig(model = File(d, File(model).name).path, tokens = File(d, "tokens.txt").path),
            numThreads = 2))
        return Sherpa(config = cfg).also { engine = it; loaded = id }
    }

    /** Blocks the worker until the clip has played, or stop() was called. */
    private fun play(samples: FloatArray, rate: Int, my: Int) {
        val t = AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_FLOAT).setSampleRate(rate).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setTransferMode(AudioTrack.MODE_STATIC)
            .setBufferSizeInBytes(maxOf(samples.size * 4, 4096))
            .build()
        track = t
        try {
            t.write(samples, 0, samples.size, AudioTrack.WRITE_BLOCKING)
            t.play()
            val end = System.currentTimeMillis() + samples.size * 1000L / rate + 80
            while (System.currentTimeMillis() < end && my == gen) Thread.sleep(20)
        } finally {
            try { t.stop() } catch (_: Exception) {}
            t.release(); if (track === t) track = null
        }
    }

    @JavascriptInterface
    fun stop() { gen++; try { track?.pause() } catch (_: Exception) {} }

    fun release() { stop(); worker.execute { engine?.release(); engine = null; loaded = null } }

    private fun evt(kind: String, type: String, id: String) = JSONObject().put("kind", kind).put("type", type).put("id", id)
}
