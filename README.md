# Counter

**[Open Counter in your browser](https://ericpker.github.io/counter/)** · [Android builds](https://github.com/ericpker/counter/actions/workflows/android.yml) · [Microphone help](#microphone-help)

One tally with a large **+** button, **Subtract one** and a confirmed reset. The Android app and the website each remember their own total on the current device. There's no account, sync or analytics.

| Control | Android | Browser |
| --- | --- | --- |
| Tap | Add or correct a count | Tap, click or activate the focused button with a keyboard |
| Sounds | Count separate bursts through the microphone | Same behavior in browsers with Web Audio and microphone access |
| Speech | Set the total from one spoken count | Same behavior where the browser offers speech recognition |
| Volume buttons | Optional Up to add and Down to subtract | Left to the operating system |

## Count by ear

Choose **Sounds** or **Speech**, then press **Start listening**. Choosing the mode alone never requests microphone access. Tap **Stop** to cancel. Changing modes, leaving the screen or opening Reset ends capture. Listening never starts automatically on return.

- **Sounds** adds one for each distinct burst. Try four taps with a short pause between them. A steady tone counts once. Noise, echoes and connected syllables can affect the result. Audio levels are processed on the device. Counter keeps no recording.
- **Speech** listens for one phrase in English, then stops. Say “one two three four” to set the total to 4, or “twenty one” to set it to 21. **Undo** restores the previous total. A manual change cancels pending speech. Names, commands, zero and unrecognized phrases leave the count alone. The trial supports 1–99. Recognition can join digits, so check the result.
- The device or browser may send speech audio to its recognition service. Android requests offline recognition when possible. Counter saves only the total. For local audio processing, choose **Sounds**.

### Microphone help

On [the live site](https://ericpker.github.io/counter/), choose **Sounds → Start listening**. If there is no prompt, check for **Listening** and a moving sound meter first. The browser may already have permission.

If Firefox reports a blocked microphone, reload the page and try **Sounds → Start listening** again. A reload can clear a temporary block. If there is still no prompt on Android, check both permissions.

1. In Firefox, open **Settings → Site settings** (called **Site permissions** in some versions). Choose **Microphone → Ask to allow**. Under **Exceptions**, check `ericpker.github.io` and remove any microphone block.
2. In [Android settings](https://support.mozilla.org/en-US/kb/how-manage-your-camera-and-microphone-permissions), open **Apps → Firefox → Permissions → Microphone** and allow access while using the app. Check the phone’s **Microphone access** switch too.
3. Return to Counter, reload and try **Sounds → Start listening**. Allow the site when prompted. Keep the site's stored data intact to preserve your count.

**Speech** needs a separate [browser speech recognition feature](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition#browser_compatibility). Firefox for Android lacks it, so Speech cannot start there even with microphone access. Use the [Android app](#android) or a supported browser for spoken numbers. **Sounds** counts separate noises without interpreting words. **Tap** always works without a microphone.

## Android

In **Actions → Build Counter APK**, open a successful main push or manual run and download `counter-debug-<short-sha>.apk` under **Artifacts**. The debug download expires after seven days. These builds are for testing. A different debug signing key may prevent an update. Record any important count before removing a previous install.

**Volume buttons** starts off. When enabled, the focused activity consumes volume key presses, repeats and releases. A hold changes the tally once. Turning off the switch, losing focus, locking the phone or switching apps returns control to Android. The next session starts with volume counting off.

To build from a clean clone, use Flutter 3.50.3, JDK 25, Python 3, Bash and a configured Android SDK. Run these commands from the repository root.

```bash
bash tool/android.sh
flutter pub get --enforce-lockfile
flutter analyze --no-pub
python3 -B -m unittest discover -s tool
python3 tool/run_tests.py
(cd android && ./gradlew :app:testDebugUnitTest)
flutter build apk --debug --no-pub
```

The APK is `build/app/outputs/flutter-apk/app-debug.apk`. The runner under `android/` is generated. Edit the Kotlin sources in `platform/` and the launcher art in `art/icon.svg`. If the runner differs, keep local edits by moving it aside before rerunning the setup command. To render a set of example screens under `build/previews/`, run `COUNTER_PREVIEWS=1 flutter test --no-pub`.

## Website

**[Launch the live website](https://ericpker.github.io/counter/)**. No download or setup is needed.

Serve the static files in `docs/` from any HTTPS host. For [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site), select **Deploy from a branch**, **main**, **/docs** and save. This only publishes the site files. The APK workflow runs separately.

For a local trial, run the following command and open [localhost](http://localhost:8000/).

```bash
python3 -m http.server 8000 --bind 127.0.0.1 --directory docs
```

Or run `node tool/standalone.mjs` and open `build/Counter.html`. Tap works offline. Microphone features need a secure context and permission. Some browsers limit access in a file opened directly. Use HTTPS or localhost for the most reliable trial. Different browsers, files and sites can have separate totals. Clearing site data can erase a saved count.

### Website checks

Use a recent Node.js 22 or newer, and sandboxed Chrome. CI uses Node 26.

```bash
npm install --no-save --package-lock=false --ignore-scripts eslint@10.1.0 @eslint/js@10.0.1 globals@13.23.0 playwright@1.66.1
node node_modules/eslint/bin/eslint.js .
node --test test/*.test.mjs
node test/browser.mjs
```

For Firefox, install it with `node node_modules/playwright/cli.js install firefox` and run `node test/browser.mjs --firefox`. The browser tests use a temporary loopback address, a synthetic sound stream, a working audio output (a silent sink works) and simulated speech events. They check the served site and portable file. Real speech recognition accuracy and physical key routing require a device.

## Phone checks

1. Start at zero. Tap twice. In the app, enable **Volume buttons**. Hold Up, release, press Up twice, then Down once. Expect 4 and unchanged audio volume. Repeat at minimum and maximum volume.
2. Switch away, use the keys for audio and return. Expect the tally and an off switch. Reopen, cancel Reset, then confirm it. Subtract should stop at zero.
3. In each client, start **Sounds** and make four separated taps. Try a continuous sound. Stop and verify the microphone indicator clears. Try denial, retry and switching away while listening.
4. In the app or a supported browser, try **Speech** with “one two three four”, check for 4 and tap Undo. Confirm you can cancel before a result, adjust manually and see Stop in portrait and landscape. In Firefox for Android, check the unsupported message and switch back to Sounds.
