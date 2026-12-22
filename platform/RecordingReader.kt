package dev.ericpker.counter

import org.json.JSONArray
import org.json.JSONObject
import org.vosk.LibVosk
import org.vosk.Model
import org.vosk.Recognizer
import java.io.File
import java.util.concurrent.CancellationException

internal object RecordingReader {
    const val RATE = 16000

    fun read(modelDir: File, samples: ShortArray, words: List<String>, active: () -> Boolean): String =
        withRecognizer(modelDir, words, active) { reader ->
            transcript(samples, active, { chunk, n ->
                if (reader.acceptWaveForm(chunk, n)) JSONObject(reader.result).getString("text")
                else null
            }, { JSONObject(reader.finalResult).getString("text") })
        }

    fun <T> withRecognizer(
        modelDir: File, words: List<String>, active: () -> Boolean, action: (Recognizer) -> T,
    ): T {
        if (!active()) throw CancellationException()
        // A native recognizer may abort on an empty grammar. Keep the unknown
        // token too, so unrelated words can be reported instead of forced into counts.
        require("[unk]" in words && words.any { it != "[unk]" } && words.none { it.isBlank() })
        LibVosk.vosk_set_log_level(-2)
        val grammar = JSONArray(words).toString()
        return Model(modelDir.absolutePath).use { model ->
            if (!active()) throw CancellationException()
            Recognizer(model, RATE.toFloat(), grammar).use(action)
        }
    }

    // Each pause may end an utterance. Only the end of the recording ends the
    // count. Pad short words with the same quarter second of quiet as the website.
    fun transcript(
        samples: ShortArray,
        active: () -> Boolean,
        accept: (ShortArray, Int) -> String?,
        finish: () -> String,
    ): String {
        val parts = mutableListOf<String>()
        val chunk = ShortArray(RATE / 4)
        fun send(n: Int) {
            if (!active()) throw CancellationException()
            accept(chunk, n)?.let { parts.add(it) }
        }
        send(chunk.size)
        for (offset in samples.indices step chunk.size) {
            val n = minOf(chunk.size, samples.size - offset)
            samples.copyInto(chunk, 0, offset, offset + n)
            send(n)
        }
        chunk.fill(0)
        send(chunk.size)
        if (!active()) throw CancellationException()
        parts.add(finish())
        return parts.filter { it.isNotBlank() }.joinToString(" ")
    }
}
