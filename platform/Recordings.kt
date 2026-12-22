package dev.ericpker.counter

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Handler
import android.os.Looper
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

/** The review dialog owns one in-memory clip. No audio crosses the platform channel. */
internal class Recordings(
    private val channel: MethodChannel,
    private val model: RecordingModel,
    private val foreground: () -> Boolean,
) {
    private class Clip(val id: Int, val samples: ShortArray) {
        val ms = samples.size * 1000 / RecordingReader.RATE
    }

    private companion object {
        // Serialize model changes and reads even across activity recreation.
        val worker = ThreadPoolExecutor(0, 1, 10, TimeUnit.SECONDS, LinkedBlockingQueue())
    }

    private val main = Handler(Looper.getMainLooper())
    @Volatile private var clip: Clip? = null
    @Volatile private var installation: Any? = null
    private var disposed = false
    private var player: AudioTrack? = null
    private val playbackTimeout = Runnable { interrupt() }

    fun recorded(id: Int, samples: ShortArray) {
        val fresh = Clip(id, samples)
        clip = fresh
        channel.invokeMethod("recorded", mapOf("id" to id, "ms" to fresh.ms))
    }

    fun discard(id: Int? = null) {
        if (id != null && clip?.id != id) return
        stopPlayback()
        clip = null
    }

    fun interrupt() {
        if (player == null) return
        stopPlayback()
        channel.invokeMethod("played", clip?.id)
    }

    fun dispose() {
        disposed = true
        discard()
        installation = null
        channel.setMethodCallHandler(null)
    }

    fun stream(
        id: Int, words: List<String>, active: () -> Boolean,
        start: StartCapture, end: (String?) -> Unit,
    ) {
        // Keep the model open on the same serialized worker as clip reads and removal.
        schedule(active, {
            if (!model.ready()) throw MissingModel()
            SpeechStream(active) { event, text ->
                main.post {
                    if (!disposed && active()) {
                        channel.invokeMethod(event, mapOf("id" to id, "text" to text))
                    }
                }
            }.listen(model.directory, words, start)
        }) { _, failure ->
            if (active()) end(if (failure == "failed") "unavailable" else failure)
        }
    }

    fun handle(call: MethodCall, result: MethodChannel.Result) {
        when (call.method) {
            "play" -> {
                val current = clip
                result.success(current != null && current.id == call.arguments && foreground() && play(current))
            }
            "pause" -> {
                if (clip?.id == call.arguments) stopPlayback()
                result.success(null)
            }
            "status" -> onWorker(result) { model.ready() }
            "install" -> {
                val request = Any()
                installation = request
                val active = { installation === request }
                onWorker(result, active) {
                    model.download(active)
                    model.ready()
                }
            }
            "cancelInstall" -> {
                installation = null
                result.success(null)
            }
            "remove" -> {
                installation = null
                onWorker(result) {
                    model.remove()
                    null
                }
            }
            "read" -> {
                val current = clip
                if (current == null || current.id != call.argument<Int>("id")) {
                    return result.error("canceled", null, null)
                }
                val words = call.argument<List<String>>("vocabulary")
                if (words.isNullOrEmpty()) return result.error("unavailable", null, null)
                val active = { clip === current }
                onWorker(result, active) {
                    if (!model.ready()) throw MissingModel()
                    RecordingReader.read(model.directory, current.samples, words, active)
                }
            }
            else -> result.notImplemented()
        }
    }

    private class MissingModel : Exception()

    private fun onWorker(
        result: MethodChannel.Result, active: () -> Boolean = { true }, task: () -> Any?,
    ) {
        schedule(active, task) { value, error ->
            if (error == null) result.success(value) else result.error(error, null, null)
        }
    }

    private fun schedule(
        active: () -> Boolean, task: () -> Any?, complete: (Any?, String?) -> Unit,
    ) {
        worker.execute {
            var failure: String? = null
            var value: Any? = null
            try {
                if (active()) value = task()
            } catch (_: MissingModel) {
                failure = "missing"
            } catch (_: SpeechStream.Overloaded) {
                failure = "overloaded"
            } catch (_: Exception) {
                failure = "failed"
            } catch (_: LinkageError) {
                failure = "unavailable"
            }
            main.post {
                if (disposed) return@post
                complete(value, if (active()) failure else "canceled")
            }
        }
    }

    private fun stopPlayback() {
        main.removeCallbacks(playbackTimeout)
        player?.release()
        player = null
    }

    private fun play(current: Clip): Boolean {
        if (player != null) return false
        return try {
            val audio = current.samples
            val track = AudioTrack.Builder()
                .setAudioAttributes(AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                .setAudioFormat(AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(RecordingReader.RATE)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                .setTransferMode(AudioTrack.MODE_STATIC)
                .setBufferSizeInBytes(audio.size * 2)
                .build()
            player = track
            check(track.write(audio, 0, audio.size) == audio.size)
            track.setPlaybackPositionUpdateListener(object : AudioTrack.OnPlaybackPositionUpdateListener {
                override fun onMarkerReached(track: AudioTrack) {
                    if (track === player) interrupt()
                }
                override fun onPeriodicNotification(track: AudioTrack) {}
            })
            check(track.setNotificationMarkerPosition(audio.size) == AudioTrack.SUCCESS)
            track.play()
            // Reclaim the track if the audio device disappears before its final marker.
            main.postDelayed(playbackTimeout, current.ms + 1000L)
            true
        } catch (_: RuntimeException) {
            stopPlayback()
            false
        }
    }
}
