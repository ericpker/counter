package dev.ericpker.counter

import android.view.KeyEvent

/** Let Android handle every key unless counting is explicitly enabled. */
class VolumeButtons(private val adjust: (Int) -> Unit) {
    var enabled = false

    fun handle(code: Int, action: Int, repeats: Int): Boolean {
        if (!enabled) return false
        val delta = when (code) {
            KeyEvent.KEYCODE_VOLUME_UP -> 1
            KeyEvent.KEYCODE_VOLUME_DOWN -> -1
            else -> return false
        }
        // Consume repeats and release too, but only count the first press.
        if (action == KeyEvent.ACTION_DOWN && repeats == 0) adjust(delta)
        return true
    }
}
