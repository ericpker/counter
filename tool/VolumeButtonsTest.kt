package dev.ericpker.counter

import android.view.KeyEvent.*
import org.junit.Test

class VolumeButtonsTest {
    @Test
    fun countsDistinctPressesAndConsumesRepeatsOnlyWhileEnabled() {
        var total = 0
        val keys = VolumeButtons { total += it }
        check(!keys.handle(KEYCODE_VOLUME_UP, ACTION_DOWN, 0))
        keys.enabled = true
        check(!keys.handle(KEYCODE_POWER, ACTION_DOWN, 0))
        check(!keys.handle(KEYCODE_VOLUME_MUTE, ACTION_DOWN, 0))
        check(keys.handle(KEYCODE_VOLUME_UP, ACTION_DOWN, 0))
        for (repeat in 1..30) check(keys.handle(KEYCODE_VOLUME_UP, ACTION_DOWN, repeat))
        check(keys.handle(KEYCODE_VOLUME_UP, ACTION_UP, 0))
        check(total == 1)
        repeat(2) {
            check(keys.handle(KEYCODE_VOLUME_UP, ACTION_DOWN, 0))
            check(keys.handle(KEYCODE_VOLUME_UP, ACTION_UP, 0))
        }
        check(total == 3)
        check(keys.handle(KEYCODE_VOLUME_DOWN, ACTION_DOWN, 0))
        check(keys.handle(KEYCODE_VOLUME_DOWN, ACTION_DOWN, 1))
        check(keys.handle(KEYCODE_VOLUME_DOWN, ACTION_UP, 0))
        check(total == 2)
        keys.enabled = false
        check(!keys.handle(KEYCODE_VOLUME_DOWN, ACTION_DOWN, 0))
        check(total == 2)
    }
}
