package dev.ericpker.counter

import android.media.AudioRecord
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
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
}
