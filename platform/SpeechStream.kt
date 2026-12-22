package dev.ericpker.counter

import org.json.JSONObject
import java.io.File
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.CancellationException
import java.util.concurrent.ExecutionException
import java.util.concurrent.Future
import java.util.concurrent.TimeUnit

internal typealias StartCapture = ((ShortArray) -> Unit) -> Future<*>

/** One local recognizer owns the entire session. Only text crosses the platform channel. */
internal class SpeechStream(
    private val active: () -> Boolean,
    private val emit: (String, String) -> Unit,
) {
    class Overloaded : Exception()
    data class Result(val text: String, val complete: Boolean)

    fun listen(model: File, words: List<String>, start: StartCapture) {
        RecordingReader.withRecognizer(model, words, active) { reader ->
            process(start, { block ->
                if (reader.acceptWaveForm(block, block.size)) {
                    Result(JSONObject(reader.result).getString("text"), true)
                } else {
                    Result(JSONObject(reader.partialResult).getString("partial"), false)
                }
            }, { JSONObject(reader.finalResult).getString("text") })
        }
    }

    fun process(start: StartCapture, accept: (ShortArray) -> Result, finish: () -> String) {
        var draft = ""
        fun publish(result: Result) {
            if (!active()) throw CancellationException()
            val text = result.text.trim()
            if (result.complete && text.isNotEmpty()) {
                draft = ""
                emit("segment", text)
            } else if (text != draft) {
                draft = text
                emit("partial", text)
            }
        }

        // Pad once per session. Pauses finish individual phrases inside Vosk.
        val quiet = ShortArray(RecordingReader.RATE / 4)
        if (!active()) throw CancellationException()
        publish(accept(quiet))
        // Allow two seconds of processing lag. Dropping a block could turn
        // "add ten" into an unintended replacement total of ten.
        val pending = ArrayBlockingQueue<ShortArray>(20)
        val microphone = start { if (!pending.offer(it)) throw Overloaded() }
        try {
            while (active()) {
                if (microphone.isDone) {
                    microphone.get() // Propagate capture failures before accepting the tail.
                    if (pending.isEmpty()) break
                }
                pending.poll(50, TimeUnit.MILLISECONDS)?.let { publish(accept(it)) }
            }
        } catch (e: ExecutionException) {
            if (e.cause is Overloaded) throw Overloaded()
            throw e
        } finally {
            microphone.cancel(true)
        }
        if (!active()) throw CancellationException()
        publish(accept(quiet))
        publish(Result(finish(), true))
    }
}
