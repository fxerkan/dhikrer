package com.fxerkan.zikirci

import com.google.mlkit.genai.common.DownloadStatus
import com.google.mlkit.genai.common.FeatureStatus
import com.google.mlkit.genai.prompt.Generation
import com.google.mlkit.genai.prompt.TextPart
import com.google.mlkit.genai.prompt.generateContentRequest
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * On-device AI (Gemini Nano through ML Kit GenAI, no internet, no account) for spoken
 * commands the app's own parser does not understand. The model only REWRITES the sentence
 * into one of the app's known command sentences; the web layer then runs that sentence
 * through the same parser, so the model can never do anything the user could not say.
 * Supported on recent Pixels (Pixel 9 / 10 ...); elsewhere status() is "unavailable".
 */
object DeviceAi {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val model by lazy { Generation.getClient() }

    /** "available" | "downloadable" | "downloading" | "unavailable" */
    fun status(done: (String) -> Unit) = scope.launch {
        val s = try {
            when (model.checkStatus()) {
                FeatureStatus.AVAILABLE -> "available"
                FeatureStatus.DOWNLOADABLE -> "downloadable"
                FeatureStatus.DOWNLOADING -> "downloading"
                else -> "unavailable"
            }
        } catch (e: Throwable) { "unavailable" }
        done(s)
    }

    /** Downloads the model when the user turns the feature on (Play services does it, once). */
    fun prepare(done: (String) -> Unit) = scope.launch {
        try {
            model.download().collect { st ->
                when (st) {
                    is DownloadStatus.DownloadCompleted -> done("available")
                    is DownloadStatus.DownloadFailed -> done("unavailable")
                    else -> {}
                }
            }
        } catch (e: Throwable) { done("unavailable") }
    }

    fun rewrite(prompt: String, done: (String?) -> Unit) = scope.launch {
        val out = try {
            val r = model.generateContent(generateContentRequest(TextPart(prompt)) {
                temperature = 0.1f
                maxOutputTokens = 40
            })
            r.candidates.firstOrNull()?.text?.trim()
        } catch (e: Throwable) { null }
        done(out)
    }
}
