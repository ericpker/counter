package dev.ericpker.counter

import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.view.KeyEvent
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    private var channel: MethodChannel? = null
    private var microphone: Microphone? = null
    private var speechSettings: SpeechSettings? = null
    private val buttons = VolumeButtons { channel?.invokeMethod("adjust", it) }
    private var resumed = false

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        val messenger = flutterEngine.dartExecutor.binaryMessenger
        speechSettings = SpeechSettings(this, MethodChannel(messenger, "counter/speech-settings"))
        microphone = Microphone(
            this,
            MethodChannel(messenger, "counter/microphone"),
            MethodChannel(messenger, "counter/recording"),
        ) {
            resumed && hasWindowFocus()
        }
        channel = MethodChannel(messenger, "counter/volume")
        channel?.setMethodCallHandler { call, result ->
            if (call.method == "setEnabled") {
                buttons.enabled = call.arguments == true && resumed && hasWindowFocus()
                result.success(buttons.enabled)
            } else {
                result.notImplemented()
            }
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        return buttons.handle(event.keyCode, event.action, event.repeatCount) ||
            super.dispatchKeyEvent(event)
    }

    private fun disarm() {
        if (!buttons.enabled) return
        buttons.enabled = false
        channel?.invokeMethod("disarmed", null)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        if (!hasFocus) {
            disarm()
            microphone?.interrupt()
        }
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) microphone?.onForeground()
    }

    override fun onRequestPermissionsResult(
        requestCode: Int, permissions: Array<out String>, grantResults: IntArray,
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == Microphone.PERMISSION) {
            microphone?.permissionResult(grantResults.firstOrNull() == PERMISSION_GRANTED)
        }
    }

    override fun onResume() {
        super.onResume()
        resumed = true
        microphone?.onForeground()
    }

    override fun onPause() {
        resumed = false
        disarm()
        microphone?.interrupt()
        super.onPause()
    }

    override fun onStop() {
        microphone?.interrupt(leaving = true)
        super.onStop()
    }

    override fun cleanUpFlutterEngine(flutterEngine: FlutterEngine) {
        speechSettings?.dispose()
        speechSettings = null
        microphone?.dispose()
        microphone = null
        buttons.enabled = false
        channel?.setMethodCallHandler(null)
        channel = null
        super.cleanUpFlutterEngine(flutterEngine)
    }
}
