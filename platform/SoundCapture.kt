package dev.ericpker.counter

import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import kotlin.math.sqrt

/** Read five 10 ms frames at a time. Only normalized sound levels leave this thread. */
internal object SoundCapture {
    private const val RATE = 44100
    private const val CHANNELS = AudioFormat.CHANNEL_IN_MONO
    private const val FORMAT = AudioFormat.ENCODING_PCM_16BIT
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

    fun read(active: () -> Boolean, ready: () -> Unit, deliver: (DoubleArray) -> Unit) {
        if (!active()) return
        val minimum = AudioRecord.getMinBufferSize(RATE, CHANNELS, FORMAT)
        check(minimum > 0)
        val samples = ShortArray(FRAME * 5)
        val recorder = AudioRecord(
            MediaRecorder.AudioSource.MIC, RATE, CHANNELS, FORMAT, maxOf(minimum, samples.size * 4)
        )
        try {
            check(recorder.state == AudioRecord.STATE_INITIALIZED)
            if (!active()) return
            recorder.startRecording()
            check(recorder.recordingState == AudioRecord.RECORDSTATE_RECORDING)
            ready()
            var offset = 0
            while (active()) {
                val n = recorder.read(samples, offset, samples.size - offset)
                check(n > 0)
                offset += n
                if (offset == samples.size) {
                    deliver(levels(samples))
                    offset = 0
                }
            }
        } finally {
            recorder.release()
        }
    }
}
