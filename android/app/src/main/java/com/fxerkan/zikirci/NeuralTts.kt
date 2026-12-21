package com.fxerkan.zikirci

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import com.k2fsa.sherpa.onnx.GenerationConfig
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * Downloadable offline neural voices (Piper/VITS via sherpa-onnx, prototype).
 *
 * A voice is two files fetched once from Hugging Face into app files (filesDir/tts/<id>/):
 * the .onnx model and tokens.txt. Nothing else goes over the network and nothing is sent.
 * sherpa-onnx 2.x has no text frontend for Piper (espeak-ng is GPL and was removed), so the
 * page passes ready phonemes (voice/g2p.js); without them the caller uses the OS voice.
 */
class NeuralTts(private val ctx: Context, private val emit: (org.json.JSONObject) -> Unit) {

    data class Voice(val id: String, val lang: String, val name: String, val repo: String, val onnx: String, val mb: Int, val licence: String)

    companion object {
        // ponytail: fixed catalogue; tr + ar only, the languages voice/g2p.js covers.
        val CATALOG = listOf(
            Voice("tr_TR-fahrettin-medium", "tr", "Fahrettin", "csukuangfj/vits-piper-tr_TR-fahrettin-medium", "tr_TR-fahrettin-medium.onnx", 63, "CC0"),
            Voice("tr_TR-fettah-medium", "tr", "Fettah", "csukuangfj/vits-piper-tr_TR-fettah-medium", "tr_TR-fettah-medium.onnx", 63, "CC0"),
            Voice("ar_JO-kareem-medium", "ar", "Kareem", "csukuangfj/vits-piper-ar_JO-kareem-medium", "ar_JO-kareem-medium.onnx", 63, "unclear"),
        )
        const val PREFIX = "neural:"

        /** false when the native library is missing (e.g. an ABI it was not built for). */
        val available: Boolean by lazy {
            try { System.loadLibrary("sherpa-onnx-jni"); true } catch (_: Throwable) { false }
        }
    }

    private val worker = Executors.newSingleThreadExecutor()
    private val net = Executors.newSingleThreadExecutor()
    private var loadedId: String? = null
    private var engine: OfflineTts? = null
    private var track: AudioTrack? = null
    @Volatile private var gen = 0          // bumped by stop(): drops queued / running speech

    private fun dir(v: Voice) = File(ctx.filesDir, "tts/${v.id}")
    fun installed(v: Voice) = File(dir(v), v.onnx).exists() && File(dir(v), "tokens.txt").exists()
    fun find(id: String) = CATALOG.firstOrNull { PREFIX + it.id == id }

    fun voicesFor(lang: String): List<Voice> =
        if (!available) emptyList() else CATALOG.filter { it.lang == lang.take(2).lowercase() }

    // ------------------------------------------------------------ download
    fun download(id: String) {
        val v = find(id) ?: return
        net.execute {
            val d = dir(v).apply { mkdirs() }
            try {
                for (name in listOf("tokens.txt", v.onnx)) {
                    val out = File(d, name)
                    if (out.exists()) continue
                    val part = File(d, "$name.part")
                    // HF redirects /resolve/ to its CDN (https → https), which HttpURLConnection follows
                    val c = URL("https://huggingface.co/${v.repo}/resolve/main/$name").openConnection() as HttpURLConnection
                    c.connectTimeout = 15000; c.readTimeout = 30000
                    if (c.responseCode != 200) throw IllegalStateException("HTTP ${c.responseCode}")
                    val total = c.contentLengthLong
                    var done = 0L; var lastPct = -1
                    c.inputStream.use { inp -> part.outputStream().use { o ->
                        val buf = ByteArray(1 shl 16)
                        while (true) {
                            val n = inp.read(buf); if (n < 0) break
                            o.write(buf, 0, n); done += n
                            val pct = if (total > 0) (done * 100 / total).toInt() else 0
                            if (name == v.onnx && pct != lastPct) { lastPct = pct; emit(evt("progress", id).put("pct", pct)) }
                        }
                    } }
                    if (total > 0 && part.length() != total) throw IllegalStateException("short download")
                    part.renameTo(out)
                }
                emit(evt("done", id))
            } catch (e: Exception) {
                d.listFiles()?.filter { it.name.endsWith(".part") }?.forEach { it.delete() }
                emit(evt("error", id).put("error", e.message ?: "download failed"))
            }
        }
    }

    fun delete(id: String) {
        val v = find(id) ?: return
        worker.execute {
            if (loadedId == v.id) { engine?.release(); engine = null; loadedId = null }
            dir(v).deleteRecursively()
        }
    }

    private fun evt(type: String, id: String) = org.json.JSONObject().put("kind", "dl").put("type", type).put("id", id)

    // ------------------------------------------------------------ speech
    /** Speaks [phonemes] (IPA from voice/g2p.js) with voice [id]; [done] runs when it ends or fails. */
    fun speak(id: String, phonemes: String, rate: Float, done: (ok: Boolean) -> Unit) {
        val v = find(id)
        if (v == null || !installed(v) || !available) { done(false); return }
        val my = gen
        worker.execute {
            if (my != gen) { done(true); return@execute }
            try {
                val t0 = System.nanoTime()
                val tts = load(v)
                val t1 = System.nanoTime()
                val cfg = GenerationConfig(speed = rate.coerceIn(0.5f, 2f), phonemeCodepoints = arrayOf(phonemes.codePoints().toArray()))
                val audio = tts.generateWithConfig("", cfg)
                val genMs = (System.nanoTime() - t1) / 1e6; val audMs = audio.samples.size * 1000.0 / audio.sampleRate
                android.util.Log.d("NeuralTts", "${v.id} load=%.0fms gen=%.0fms audio=%.0fms rtf=%.3f".format((t1 - t0) / 1e6, genMs, audMs, genMs / audMs))
                if (my != gen) { done(true); return@execute }
                play(audio.samples, audio.sampleRate, my)
                done(true)
            } catch (e: Throwable) { done(false) }
        }
    }

    private fun load(v: Voice): OfflineTts {
        engine?.let { if (loadedId == v.id) return it }
        engine?.release()
        val d = dir(v)
        val cfg = OfflineTtsConfig(model = OfflineTtsModelConfig(
            vits = OfflineTtsVitsModelConfig(model = File(d, v.onnx).path, tokens = File(d, "tokens.txt").path),
            numThreads = 2))
        return OfflineTts(config = cfg).also { engine = it; loadedId = v.id }
    }

    /** Blocks the worker until the clip has played (or stop() was called). */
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
            val endMs = System.currentTimeMillis() + samples.size * 1000L / rate + 100
            while (System.currentTimeMillis() < endMs && my == gen) Thread.sleep(20)
        } finally {
            try { t.stop() } catch (_: Exception) {}
            t.release(); if (track === t) track = null
        }
    }

    fun stop() { gen++; try { track?.pause() } catch (_: Exception) {} }

    fun release() { stop(); worker.execute { engine?.release(); engine = null; loadedId = null } }
}
