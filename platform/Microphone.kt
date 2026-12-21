package dev.ericpker.counter

import android.Manifest.permission.RECORD_AUDIO
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import io.flutter.plugin.common.MethodChannel
import java.util.concurrent.Executors

/** Only an explicit Start request can create a session. All callbacks identify its owner. */
internal class Microphone(
    private val activity: Activity,
    private val channel: MethodChannel,
    private val foreground: () -> Boolean,
) {
    companion object {
        const val PERMISSION = 5309
    }

    private val main = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor()
    private var current: Session? = null
    private var requesting = false

    init {
        channel.setMethodCallHandler { call, result ->
            when (call.method) {
                "start" -> {
                    val id = call.argument<Int>("id")
                    val mode = call.argument<String>("mode")
                    result.success(id != null && (mode == "speech" || mode == "sounds") &&
                        start(id, mode))
                }
                "stop" -> {
                    if (current?.id == call.arguments) current?.close()
                    result.success(null)
                }
                else -> result.notImplemented()
            }
        }
    }

    private fun start(id: Int, mode: String): Boolean {
        if (requesting || current != null || !foreground()) return false
        val session = Session(id, mode)
        current = session
        if (activity.checkSelfPermission(RECORD_AUDIO) == PERMISSION_GRANTED) {
            onForeground()
        } else {
            requesting = true
            try {
                activity.requestPermissions(arrayOf(RECORD_AUDIO), PERMISSION)
            } catch (_: RuntimeException) {
                requesting = false
                session.finish("end", "denied")
            }
        }
        return true
    }

    fun permissionResult(granted: Boolean) {
        if (!requesting) return
        requesting = false
        if (granted) onForeground() else current?.finish("end", "denied")
    }

    fun onForeground() {
        val session = current ?: return
        if (!session.started && !requesting && foreground()) session.begin()
    }

    // A permission dialog can take focus before capture has begun. Leaving the
    // activity entirely also cancels a pending grant, so returning never arms it.
    fun interrupt(leaving: Boolean = false) {
        val session = current ?: return
        if (session.started || leaving) session.finish("end", "interrupted")
    }

    fun dispose() {
        current?.close()
        channel.setMethodCallHandler(null)
        worker.shutdown()
    }

    private inner class Session(val id: Int, val mode: String) : RecognitionListener {
        var started = false
        @Volatile private var closed = false
        private var recognizer: SpeechRecognizer? = null
        private val timeout = Runnable { finish("end", "unheard") }

        fun begin() {
            started = true
            if (mode == "sounds") {
                worker.execute {
                    try {
                        SoundCapture.read(
                            active = { !closed },
                            ready = { main.post { send("ready") } },
                            deliver = { levels -> main.post { send("levels", levels) } },
                        )
                    } catch (_: RuntimeException) {
                        main.post { finish("end", "unavailable") }
                    }
                }
                return
            }
            try {
                if (!SpeechRecognizer.isRecognitionAvailable(activity)) {
                    finish("end", "no-service")
                    return
                }
                val service = SpeechRecognizer.createSpeechRecognizer(activity)
                recognizer = service
                service.setRecognitionListener(this)
                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US")
                    putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
                    putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                }
                main.postDelayed(timeout, 30000)
                service.startListening(intent)
            } catch (_: RuntimeException) {
                finish("end", "no-service")
            }
        }

        private fun send(name: String, data: Any? = null) {
            if (!closed) channel.invokeMethod(name, mapOf("id" to id, "data" to data))
        }

        fun finish(name: String, data: String) {
            if (closed) return
            send(name, data)
            close()
        }

        fun close() {
            if (closed) return
            closed = true
            current = null
            main.removeCallbacks(timeout)
            recognizer?.destroy()
            recognizer = null
        }

        override fun onReadyForSpeech(params: Bundle?) = send("ready")
        override fun onResults(results: Bundle?) {
            val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
            if (text == null) finish("end", "unheard") else finish("speech", text)
        }

        override fun onError(error: Int) {
            val reason = when (error) {
                SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "denied"
                SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "unheard"
                else -> "no-service"
            }
            finish("end", reason)
        }

        override fun onBeginningOfSpeech() {}
        override fun onEndOfSpeech() {}
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onRmsChanged(rmsdB: Float) {}
        override fun onPartialResults(partialResults: Bundle?) {}
        override fun onEvent(eventType: Int, params: Bundle?) {}
    }
}
