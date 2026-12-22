package dev.ericpker.counter

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import java.io.File
import java.util.concurrent.CancellationException

class RecordingReaderTest {
    @Test
    fun keepEveryUtteranceAcrossLongPausesAndFlushTheTail() {
        val samples = ShortArray(RecordingReader.RATE * 85 + 3)
        samples[11] = 1
        samples[samples.size / 2] = 2
        samples[samples.lastIndex] = 3
        var frames = 0
        var tailSeen = false
        val text = RecordingReader.transcript(samples, { true }, { data, n ->
            frames += n
            when (data.take(n).max().toInt()) {
                1 -> "ten"
                2 -> "add another ten"
                3 -> { tailSeen = true; null }
                else -> ""
            }
        }, { check(tailSeen); "add six" })
        assertEquals(samples.size + RecordingReader.RATE / 2, frames)
        assertEquals("ten add another ten add six", text)
    }

    @Test
    fun emptyOrUnconstrainedWordListsNeverReachTheNativeReader() {
        for (words in listOf(emptyList(), listOf("one"), listOf("[unk]"), listOf("", "[unk]"))) {
            assertThrows(IllegalArgumentException::class.java) {
                RecordingReader.read(File("."), ShortArray(1), words) { true }
            }
        }
    }

    @Test
    fun cancellationDoesNotReturnAPartialNumber() {
        var active = true
        assertThrows(CancellationException::class.java) {
            RecordingReader.transcript(ShortArray(RecordingReader.RATE), { active }, { _, _ ->
                active = false
                "ten"
            }, { error("No result requested after cancellation") })
        }
    }
}
