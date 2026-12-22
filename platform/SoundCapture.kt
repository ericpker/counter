package dev.ericpker.counter

import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import kotlin.math.sqrt

internal object SoundCapture {
    private const val RATE = 44100
    private const val CHANNELS = AudioFormat.CHANNEL_IN_MONO
    private const val FORMAT = AudioFormat.ENCODING_PCM_16BIT
    private const val MAX_SECONDS = 90
    const val FRAME = RATE / 100

    fun levels(samples: ShortArray): DoubleArray {
        require(samples.size % FRAME == 0)
        return DoubleArray(samples.size / FRAME) { index ->
            var sum = 0.0
            for (i in index * FRAME until (index + 1) * FRAME) {
                val value = samples[i] / 32768.0
                sum += value * value
            }
            sqrt(sum / FRAME)
        }
    }

    /** Sounds emits only normalized levels. Retained samples require an explicit Record. */
    fun read(active: () -> Boolean, ready: () -> Unit, deliver: (DoubleArray) -> Unit) {
        capture(RATE, active, ready) { recorder ->
            pump(ShortArray(FRAME * 5), active, recorder::read, deliver)
        }
    }

    fun record(active: () -> Boolean, ready: () -> Unit): ShortArray? =
        capture(RecordingReader.RATE, active, ready) { recorder ->
            val start = System.nanoTime()
            clip({ active() && System.nanoTime() - start < MAX_SECONDS * 1_000_000_000L }, recorder::read)
        }

    private fun <T> capture(
        rate: Int, active: () -> Boolean, ready: () -> Unit, collect: (AudioRecord) -> T,
    ): T? {
        if (!active()) return null
        val minimum = AudioRecord.getMinBufferSize(rate, CHANNELS, FORMAT)
        check(minimum > 0)
        // At least 100 ms of mono PCM16.
        val recorder = AudioRecord(
            MediaRecorder.AudioSource.MIC, rate, CHANNELS, FORMAT, maxOf(minimum, rate / 5)
        )
        try {
            check(recorder.state == AudioRecord.STATE_INITIALIZED)
            if (!active()) return null
            recorder.startRecording()
            check(recorder.recordingState == AudioRecord.RECORDSTATE_RECORDING)
            ready()
            return collect(recorder)
        } finally {
            recorder.release()
        }
    }

    fun clip(
        active: () -> Boolean,
        read: (ShortArray, Int, Int, Int) -> Int,
    ): ShortArray {
        val samples = ShortArray(RecordingReader.RATE * MAX_SECONDS)
        val block = ShortArray(RecordingReader.RATE / 20)
        var used = 0
        while (used < samples.size && active()) {
            val size = minOf(block.size, samples.size - used)
            val n = read(block, 0, size, AudioRecord.READ_NON_BLOCKING)
            check(n in 0..size)
            if (n == 0) Thread.sleep(10)
            else {
                block.copyInto(samples, used, 0, n)
                used += n
            }
        }
        return if (used == samples.size) samples else samples.copyOf(used)
    }

    // Recheck cancellation even if the driver stops producing samples.
    fun pump(
        samples: ShortArray,
        active: () -> Boolean,
        read: (ShortArray, Int, Int, Int) -> Int,
        deliver: (DoubleArray) -> Unit,
    ) {
        var offset = 0
        while (active()) {
            val n = read(samples, offset, samples.size - offset, AudioRecord.READ_NON_BLOCKING)
            check(n >= 0)
            if (n == 0) {
                Thread.sleep(10)
                continue
            }
            offset += n
            if (offset == samples.size) {
                if (active()) deliver(levels(samples))
                offset = 0
            }
        }
    }
}
