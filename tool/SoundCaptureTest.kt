package dev.ericpker.counter

import org.junit.Assert.assertArrayEquals
import org.junit.Test

class SoundCaptureTest {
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
