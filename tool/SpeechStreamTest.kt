package dev.ericpker.counter

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.CancellationException
import java.util.concurrent.FutureTask

class SpeechStreamTest {
    @Test
    fun provisionalWordsChangeWhileEachEndpointAndTheTailArriveOnce() {
        val events = mutableListOf<Pair<String, String>>()
        val stream = SpeechStream({ true }) { kind, text -> events.add(kind to text) }
        val seen = mutableListOf<Int>()
        var flushes = 0
        stream.process({ send ->
            FutureTask { for (i in 1..6) send(shortArrayOf(i.toShort())) }.also { it.run() }
        }, { block ->
            val sample = block[0].toInt()
            seen.add(sample)
            when (sample) {
                1, 2 -> SpeechStream.Result("add", false)
                3 -> SpeechStream.Result("add ten", false)
                4, 5 -> SpeechStream.Result("add ten", true)
                6 -> SpeechStream.Result("add six", false)
                else -> SpeechStream.Result("", true)
            }
        }, { flushes++; "add six" })
        assertEquals(listOf(0, 1, 2, 3, 4, 5, 6, 0), seen)
        assertEquals(1, flushes)
        assertEquals(listOf(
            "partial" to "add",
            "partial" to "add ten",
            "segment" to "add ten",
            "segment" to "add ten",
            "partial" to "add six",
            "partial" to "",
            "segment" to "add six",
        ), events)
    }

    @Test
    fun discardDropsPendingSpeechAndStopsCaptureWithoutAFlush() {
        var active = true
        val stream = SpeechStream({ active }) { _, _ -> error("Late update") }
        val capture = FutureTask { Unit }
        assertThrows(CancellationException::class.java) {
            stream.process({ send -> send(shortArrayOf(1)); capture }, { block ->
                if (block[0].toInt() == 1) active = false
                SpeechStream.Result(if (active) "" else "ten", true)
            }, { error("Late flush") })
        }
        assertTrue(capture.isCancelled)
    }

    @Test
    fun overloadedCaptureCannotLoseAudioSilentlyOrOfferATotal() {
        val stream = SpeechStream({ true }) { _, _ -> error("Incomplete result") }
        assertThrows(SpeechStream.Overloaded::class.java) {
            stream.process({ send ->
                FutureTask { repeat(100) { send(shortArrayOf(1)) } }.also { it.run() }
            }, { SpeechStream.Result("", true) }, { error("Incomplete flush") })
        }
    }
}
