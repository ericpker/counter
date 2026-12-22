package dev.ericpker.counter

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import io.flutter.plugin.common.MethodChannel

private const val LANGUAGE = "en-US"

// Check and request support for exactly the same service and locale used to count.
internal fun countSpeechIntent() = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
    putExtra(RecognizerIntent.EXTRA_LANGUAGE, LANGUAGE)
    putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
    putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
}

internal fun languageSupport(
    locale: String,
    installed: List<String>,
    pending: List<String>,
    available: List<String>,
): String {
    // Prefer an explicit locale in any list before trying a language-only reply.
    val requested = locale.replace('_', '-')
    for (tag in listOf(requested, requested.substringBefore('-'))) {
        fun matches(tags: List<String>) = tags.any { it.replace('_', '-').equals(tag, ignoreCase = true) }
        if (matches(installed)) return "installed"
        if (matches(pending)) return "pending"
        if (matches(available)) return "available"
    }
    return "unknown"
}

/** Never start capture from Settings. Android owns the model and any download prompt. */
internal class SpeechSettings(private val activity: Activity, private val channel: MethodChannel) {
    private val main = Handler(Looper.getMainLooper())
    private var service: SpeechRecognizer? = null
    private var canRequest = false
    private var waiting: MethodChannel.Result? = null
    private val timeout = Runnable { release() }

    init {
        channel.setMethodCallHandler { call, result ->
            when (call.method) {
                "check" -> check(result)
                "download" -> result.success(requestDownload())
                "open" -> result.success(openSettings())
                "close" -> {
                    release()
                    result.success(null)
                }
                else -> result.notImplemented()
            }
        }
    }

    private fun check(result: MethodChannel.Result) {
        release()
        if (Build.VERSION.SDK_INT < 33) {
            result.success("system")
            return
        }
        waiting = result
        main.postDelayed(timeout, 8000)
        try {
            if (!SpeechRecognizer.isRecognitionAvailable(activity)) {
                finish(result, "unavailable")
                return
            }
            val recognizer = SpeechRecognizer.createSpeechRecognizer(activity)
            service = recognizer
            recognizer.checkRecognitionSupport(
                countSpeechIntent(), activity.mainExecutor, object : RecognitionSupportCallback {
                    override fun onSupportResult(support: RecognitionSupport) {
                        finish(result, languageSupport(
                            LANGUAGE,
                            support.installedOnDeviceLanguages,
                            support.pendingOnDeviceLanguages,
                            support.supportedOnDeviceLanguages,
                        ))
                    }

                    override fun onError(error: Int) = finish(result, "unknown")
                },
            )
        } catch (_: RuntimeException) {
            finish(result, "unknown")
        }
    }

    private fun finish(result: MethodChannel.Result, state: String) {
        if (waiting !== result) return
        waiting = null
        main.removeCallbacks(timeout)
        canRequest = state == "available"
        if (!canRequest) release()
        result.success(state)
    }

    private fun requestDownload(): String {
        val recognizer = service ?: return "unknown"
        if (Build.VERSION.SDK_INT < 33 || !canRequest) return "unknown"
        canRequest = false
        return try {
            recognizer.triggerModelDownload(countSpeechIntent())
            // A request can be queued or require user approval. Only a new check can confirm it.
            "requested"
        } catch (_: RuntimeException) {
            "failed"
        }
    }

    private fun openSettings(): String {
        release()
        return try {
            activity.startActivity(Intent(Settings.ACTION_VOICE_INPUT_SETTINGS))
            "opened"
        } catch (_: RuntimeException) {
            "manual"
        }
    }

    private fun release() {
        canRequest = false
        main.removeCallbacks(timeout)
        waiting?.success("unknown")
        waiting = null
        service?.destroy()
        service = null
    }

    fun dispose() {
        release()
        channel.setMethodCallHandler(null)
    }
}
