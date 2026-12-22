package dev.ericpker.counter

import android.Manifest.permission.RECORD_AUDIO
import android.app.Activity
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.SpeechRecognizer
import android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
import io.flutter.plugin.common.MethodChannel
import java.util.concurrent.Executors

/** Only an explicit Start request can create a session. All callbacks identify its owner. */
internal class Microphone(
    private val activity: Activity,
    private val channel: MethodChannel,
    private val recordChannel: MethodChannel,
    private val foreground: () -> Boolean,
) {
    companion object {
        const val PERMISSION = 5309
    }

    private val main = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor()
    private val recordings = Recordings(recordChannel, RecordingModel(activity.noBackupFilesDir), foreground)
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
                    if (current?.mode != "record" && current?.id == call.arguments) current?.close()
                    result.success(null)
                }
                else -> result.notImplemented()
            }
        }
        recordChannel.setMethodCallHandler { call, result ->
            val id = call.arguments as? Int
            val session = current?.takeIf { it.mode == "record" && it.id == id }
            when (call.method) {
                "start" -> result.success(id != null && start(id, "record"))
                "startStream" -> {
                    val streamId = call.argument<Int>("id")
                    val words = call.argument<List<String>>("vocabulary")
                    result.success(streamId != null && !words.isNullOrEmpty() &&
                        start(streamId, "record", words))
                }
                "finish" -> {
                    if (session?.started == true) session.stopCapture()
                    else session?.finish("end", "interrupted")
                    result.success(null)
                }
                "discard" -> {
                    session?.close()
                    if (id != null) recordings.discard(id)
                    result.success(null)
                }
                else -> recordings.handle(call, result)
            }
        }
    }

    private fun start(id: Int, mode: String, streamWords: List<String>? = null): Boolean {
        if (requesting || current != null || !foreground()) return false
        recordings.discard()
        val session = Session(id, mode, streamWords)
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
        recordings.interrupt()
        val session = current ?: return
        if (session.started || leaving) session.finish("end", "interrupted")
    }

    fun dispose() {
        current?.close()
        recordings.dispose()
        channel.setMethodCallHandler(null)
        worker.shutdown()
    }

    private inner class Session(
        val id: Int, val mode: String, private val streamWords: List<String>?,
    ) : RecognitionListener {
        var started = false
        @Volatile private var finishing = false
        @Volatile private var closed = false
        private var keptScreenOn = false
        private var recognizer: SpeechRecognizer? = null
        private val timeout = Runnable { finish("end", "unheard") }

        fun begin() {
            started = true
            if (streamWords != null) {
                recordings.stream(id, streamWords, { !closed }, ::captureStream) { error ->
                    if (error != null) finish("end", error)
                    else {
                        close()
                        recordChannel.invokeMethod("finished", id)
                    }
                }
                return
            }
            if (mode == "sounds" || mode == "record") {
                worker.execute {
                    try {
                        if (mode == "record") captureClip()
                        else SoundCapture.read(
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
                main.postDelayed(timeout, 30000)
                service.startListening(countSpeechIntent())
            } catch (_: RuntimeException) {
                finish("end", "no-service")
            }
        }

        private fun recordReady() {
            main.post {
                if (closed || finishing) return@post
                if (streamWords != null && activity.window.attributes.flags and FLAG_KEEP_SCREEN_ON == 0) {
                    activity.window.addFlags(FLAG_KEEP_SCREEN_ON)
                    keptScreenOn = true
                }
                recordChannel.invokeMethod("ready", id)
            }
        }

        // Release our flag on Stop, even while the last words are still being read.
        fun stopCapture() {
            finishing = true
            if (keptScreenOn) {
                activity.window.clearFlags(FLAG_KEEP_SCREEN_ON)
                keptScreenOn = false
            }
        }

        private fun captureStream(emit: (ShortArray) -> Unit) = worker.submit {
            SoundCapture.stream(
                active = { !closed && !finishing && !Thread.currentThread().isInterrupted },
                ready = ::recordReady,
                deliver = emit,
            )
        }

        private fun captureClip() {
            val samples = SoundCapture.record(
                active = { !closed && !finishing },
                ready = ::recordReady,
            )
            main.post {
                if (closed) return@post
                if (samples == null || samples.isEmpty()) finish("end", "unavailable")
                else {
                    close()
                    recordings.recorded(id, samples)
                }
            }
        }

        private fun send(name: String, data: Any? = null) {
            if (!closed) channel.invokeMethod(name, mapOf("id" to id, "data" to data))
        }

        fun finish(name: String, data: String) {
            if (closed) return
            if (mode == "record") recordChannel.invokeMethod("end", mapOf("id" to id, "reason" to data))
            else send(name, data)
            close()
        }

        fun close() {
            if (closed) return
            closed = true
            stopCapture()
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
