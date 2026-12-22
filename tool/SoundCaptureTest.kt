package dev.ericpker.counter

import android.media.AudioRecord
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class SoundCaptureTest {
    @Test
    fun stopDuringAnEmptyReadReturnsWithoutWaitingForAnotherSample() {
        var reads = 0
        SoundCapture.pump(ShortArray(SoundCapture.FRAME), { reads == 0 }, { _, _, _, mode ->
            assertEquals(AudioRecord.READ_NON_BLOCKING, mode)
            reads++
            0
        }) { error("No audio delivered") }
        assertEquals(1, reads)
    }

    @Test
    fun partialReadsAndEmptyPollsProduceOneCompleteFrame() {
        val offsets = mutableListOf<Int>()
        var delivered = 0
        SoundCapture.pump(ShortArray(SoundCapture.FRAME), { delivered == 0 && offsets.size <= 3 }, { data, offset, size, _ ->
            offsets.add(offset)
            val count = when (offsets.size) {
                1 -> 15
                2 -> 0
                else -> size
            }
            data.fill(16384, offset, offset + count)
            count
        }) {
            assertArrayEquals(doubleArrayOf(0.5), it, 1e-10)
            delivered++
        }
        assertEquals(listOf(0, 15, 15), offsets)
        assertEquals(1, delivered)
    }

    @Test
    fun emitsOneNormalizedLevelPerTenMilliseconds() {
        val samples = ShortArray(SoundCapture.FRAME * 5) { index ->
            when (index / SoundCapture.FRAME) {
                1 -> if (index % 2 == 0) 16384 else -16384
                3 -> Short.MIN_VALUE
                4 -> Short.MAX_VALUE
                else -> 0
            }
        }
        assertArrayEquals(
            doubleArrayOf(0.0, 0.5, 0.0, 1.0, 32767.0 / 32768.0),
            SoundCapture.levels(samples), 1e-10
        )
    }

    @Test
    fun retainQuietAndPartialFramesUpToStop() {
        var reads = 0
        val result = SoundCapture.clip({ reads < 3 }) { samples, _, _, mode ->
            assertEquals(AudioRecord.READ_NON_BLOCKING, mode)
            when (++reads) {
                1 -> { samples[0] = 25; 1 }
                2 -> 0
                else -> { samples[0] = 0; samples[1] = 33; 2 }
            }
        }
        assertArrayEquals(shortArrayOf(25, 0, 33), result)
    }

    @Test
    fun clipStopsAtNinetySecondsEvenWithoutPauses() {
        val result = SoundCapture.clip({ true }) { _, _, size, _ -> size }
        assertEquals(90 * 16000, result.size)
    }

    @Test
    fun brokenRecorderCannotOfferAPartialClip() {
        var reads = 0
        assertThrows(IllegalStateException::class.java) {
            SoundCapture.clip({ true }) { _, _, _, _ -> if (++reads == 1) 13 else -1 }
        }
    }

    @Test
    fun streamKeepsOrderedIndependentBlocksAndTheShortTail() {
        val blocks = mutableListOf<ShortArray>()
        val total = RecordingReader.RATE * 2 + 17
        var sent = 0
        var first = true
        SoundCapture.streamBlocks({ sent < total }, { data, offset, request, mode ->
            assertEquals(AudioRecord.READ_NON_BLOCKING, mode)
            if (first) {
                first = false
                0
            } else {
                val size = minOf(request, 267, total - sent)
                repeat(size) { data[offset + it] = (sent++).toShort() }
                size
            }
        }, deliver = blocks::add)
        assertEquals(17, blocks.last().size)
        assertArrayEquals(ShortArray(total) { it.toShort() }, blocks.flatMap { it.asList() }.toShortArray())
    }

    @Test
    fun ninetyOneSecondsOfSilentFramesAreNotAStallOrAClipLimit() {
        var sent = 0
        var total = 0
        var listening = true
        SoundCapture.streamBlocks({ listening }, { _, _, size, _ ->
            if (sent >= 91 * RecordingReader.RATE) {
                listening = false
                0
            } else {
                sent += size
                size
            }
        }, clock = { sent * 1_000_000_000L / RecordingReader.RATE }) { block ->
            check(block.isNotEmpty() && block.size <= RecordingReader.RATE / 4)
            check(block.all { it == 0.toShort() })
            total += block.size
        }
        assertEquals(91 * RecordingReader.RATE, total)
    }

    @Test
    fun stalledStreamTimesOutFiveSecondsAfterTheLastPartialRead() {
        var nanos = 0L
        var calls = 0
        assertThrows(IllegalStateException::class.java) {
            SoundCapture.streamBlocks({ true }, { _, _, _, _ ->
                when (++calls) {
                    1 -> { nanos = 4_000_000_000L; 0 }
                    2 -> { nanos = 4_500_000_000L; 10 }
                    3 -> { nanos = 9_499_999_999L; 0 }
                    4 -> { nanos = 9_500_000_000L; 0 }
                    else -> throw AssertionError("Stalled capture did not stop")
                }
            }, { nanos }) { throw AssertionError("Offered an incomplete stream") }
        }
        assertEquals(4, calls)
    }

    @Test
    fun stopDuringAnEmptyReadKeepsTheTailEvenAtTheTimeout() {
        var nanos = 0L
        var active = true
        var tail = 0
        SoundCapture.streamBlocks({ active }, { _, offset, _, _ ->
            if (offset == 0) 17 else {
                active = false
                nanos = 5_000_000_000L
                0
            }
        }, { nanos }) { tail += it.size }
        assertEquals(17, tail)
    }
}
