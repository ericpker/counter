# Counter

**[Open Counter in your browser](https://ericpker.github.io/counter/)** · [Android builds](https://github.com/ericpker/counter/actions/workflows/android.yml) · [Microphone help](#microphone-help)

Choose **Ones** or **Tens** alongside the subtract button. Tap **+** or **+10** to count. Subtraction stops at zero and Reset asks first. Both clients remember the total locally. A fresh launch starts in Ones. No account, sync or analytics.

| Control | Android | Browser |
| --- | --- | --- |
| Tap | Add or subtract 1 or 10 | Tap, click, or press Space with the page focused |
| Sounds | Each distinct burst adds the selected amount | Same behavior with Web Audio and microphone access |
| Speech | Hands-free, Record, Type or Quick phrase | Hands-free, Record, Open file, typing or dictation, and Quick phrase where available |
| Volume buttons | Optional Up adds and Down subtracts 1 or 10 | Left to the operating system |

## Count by ear

For spoken counts, choose **[Speech → Hands-free](#hands-free)**. Use **[Record](#record-or-open-audio)** when you want to play back the audio. Choosing Speech or Sounds alone never turns on the microphone. Listening never restarts automatically.

- **Sounds → Start listening** counts separate bursts. Try four taps with a pause between them. Expect 4 in Ones or 40 in Tens. A steady tone counts once. Noise, echoes and connected syllables can affect the result. Sound levels stay on the device and this mode keeps no recording.
- **Speech** uses US English and accepts totals from 1 to 999,999. Say the actual numbers. Tens checks for jumps of ten. **Undo** reverses a change to the total. Confirming the same value adds no undo step.
- **Quick phrase** explicitly starts the browser or [Android speech service](https://developer.android.com/reference/android/speech/SpeechRecognizer). It may send audio online, even though Counter requests offline recognition on Android. A clear ordinary count in Ones applies immediately. Additions, warnings and counts in Tens wait for a choice. Stop cancels a short phrase.

### Hands-free

1. Open **Speech → Hands-free**. Approve **Download model** if needed. This is the same optional local English model used for Record. The download is about 41 MB on Android or 44 MB in the browser. See [Speech settings](#speech-settings) for storage and removal. If setup fails, Counter never switches voice services automatically.
2. Press **Start** and allow microphone access. Wait for **Listening**. Keep Counter in front. Try “ten”, pause, “add another ten”, pause, “add six”. The preview should move from 10 to 20 to 26 as the model finishes each phrase. Short-lived guesses never change the saved total.
3. Tap **Stop** to finish the last words. Check the full transcript and calculation. Edit “six” to “seven” and compare with the original. **Set to 27** applies the whole session once. **Cancel** discards it. **Undo** restores the total from before the session.

[The local model](https://alphacephei.com/vosk/) processes sound continuously across pauses. It keeps no audio recording. Speech can be misheard, particularly a short word such as “add” or numbers in background conversations. Read the proposal before accepting. Tap and Android volume counting pause while the dialog is open. Close it to count manually.

Each session ends after **15 minutes** or when you stop. There is no wake word or background listener. The app keeps the screen on while listening and the browser requests this when supported. Switching away, losing focus or an audio failure can interrupt the session. Review any words that made it through. Closing the page or app can discard the draft. A startup failure leaves the microphone off so you can retry.

### Totals and additions

With 40 already counted, try these phrases.

| Input | Result |
| --- | --- |
| “one two three four” in Ones | 4 |
| “ten twenty thirty” in Tens | 30 |
| “ten … add another ten … add six” | Preview 10 + 10 + 6 = 26 |
| “add ten … add six” | Preview 40 + 10 + 6 = 56 |
| “add six no wait seven” | Edit to “add seven” for 47, or type the intended total |

Start with **add** to build on your current total. A number at the start sets a new starting point. Use one clear number after each **add** or **add another**. Extra words, ambiguous amounts, zero and out-of-range sums need correction. Counter uses fixed counting rules and leaves self-corrections for you to interpret. Recognition can still miss words. Check the transcript and replay the audio if you used Record.

### Check a possible miscount

If you say **28, 29, 20, 21**, Counter flags the first break after 29. Your tally stays unchanged until you choose **Use 21** for the last number or **Use 31** if each number represented one item. You can also cancel and try again. A repeat or a skipped number gets the same check. If both readings end at the same number, there is only one choice to confirm.

In Tens, “ten, twenty, forty” offers 40 or the expected 30. After a sequence or two consecutive single numbers, Counter checks the next phrase against the last accepted count. Manual changes, confirmed additions, Undo, changing the step or leaving Speech start a fresh sequence. The check uses the recognized words, so a missed word or a self-correction can change the suggestion.

For typed counts, separate numbers with spaces or a comma and space. Use `1,234` for one thousand two hundred thirty-four. Use plain spaces between grouped numbers, as in `123,124 123,125`. A list with mixed comma spacing may be read as a run of smaller numbers. If dictation joins a run into `1234`, `99,100` or `90,100`, Counter asks which reading you meant unless the larger value is already the next expected count.

### Record or open audio

1. Choose **Speech → Record**, count at your own pace, then press **Stop**. Recording continues through silence for up to **90 seconds**. On the web, **Open file** also accepts audio up to 90 seconds and 5 MB without mic access.
2. Press **Play** or use the browser’s audio controls. Before downloading a model, choose **Type instead** to enter the count by hand or **Download and read** for local transcription. Counter automatically reads later clips when the model is available.
3. Check the transcript and proposed total. Edit the words directly or replace them with the intended number. The original words are available for comparison as you edit. Tap **Set to** or choose a suggested correction. **Undo** restores the earlier total.

In the app, the clip stays in memory until you dismiss it, accept a result or record again. On the web, tap **Save recording** before closing if you want to keep a copy. The browser chooses the format. Try WAV if another device cannot play it. Counter keeps no transcript history.

### Speech settings

**Android local model** · Open **Speech → gear → Hands-free and Record**. The optional [Vosk](https://alphacephei.com/vosk/android) reader uses the [small US English model 0.15](https://alphacephei.com/vosk/models). **Download model** fetches 41 MB from alphacephei.com. Allow 115 MB of space for setup. Counter verifies the download before installing about 71 MB in its private app storage. Hands-free and Record can then run offline. **Remove model → Confirm removal** leaves your count and Android voice settings alone. The app, Android speech service and browser manage separate downloads.

**Android Quick phrase** · The same gear also has a **Quick phrase** section. Android’s speech service manages its own language files. On Android 13 and newer, Counter [checks support for offline US English](https://developer.android.com/reference/android/speech/RecognitionSupport) when the service can report it. If it offers a download, tap **Request download**, approve any Android prompt and use **Check again** to confirm installation. A request can remain pending. Use **Android voice settings** to look for language controls. If the shortcut is missing, search Android Settings for “voice input” or “offline speech recognition”. Availability and removal options depend on the provider. The app prefers offline recognition but the service may use a network connection.

**Browser local model** · On the website or in the standalone file, open **Speech** and tap the gear beside **Open file**. Check whether the US English model is installed or choose **Download model** to prepare Hands-free and Record. Opening settings needs no microphone access. Once installed, Counter reads future clips automatically and shows a preview before changing the tally.

The **44 MB** download includes a [Vosk browser runtime](https://www.npmjs.com/package/@lichess-org/vosk-browser/v/0.0.3) from jsDelivr and a [packaged copy](https://huggingface.co/Andesprit/vosk-small) of the [small US English model](https://alphacephei.com/vosk/models) from Hugging Face. The browser checks the files against pinned hashes. These hosts see download requests. Your clip and recognized words stay on the device. There is no API key or per-count fee.

The unpacked model occupies about **71 MB** in the browser’s site data (IndexedDB). It is separate from files you save in Downloads. The live site, standalone page and other browsers can each have a separate copy. **Remove model → Remove** clears this copy and its automatic reading preference. The tally, saved recordings and other site data stay in place. You can download the model again later.

Counter remembers a successful setup on this browser. It can reuse the cached runtime and the model in IndexedDB. If the model is missing, Counter asks before downloading it again. The runtime may need a connection if its browser cache expires. WebAssembly, storage and enough memory are required. If recognition fails, you can still save a recording or type the number. Check for similar sounds such as “eighteen” and “eighty”.

### Keyboard dictation

In the app, choose **Speech → Type**. In Firefox for Android, choose **Speech** and tap the text field. In browsers with [built-in recognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition), choose **Speech → Use keyboard** to reach the same field.

1. Tap the microphone on your [phone keyboard](https://support.google.com/gboard/answer/2781851?hl=en) and say “twenty one”, or type `21`.
2. Check the preview and tap **Set to 21**. In the browser you can also press Enter in the keyboard field. A sequence such as “one two three four” previews **Set to 4**. Edit an incorrect result before confirming or use **Undo** afterward.

The keyboard handles its own microphone access and may use an online service. Counter receives text and saves only the total. Typing works without any microphone permission. On the web, switching modes, changing the tally or leaving the page clears unconfirmed text. In the app, cancel the dialog to discard a draft.

In the browser, **No text yet** means the field is empty. Counter cannot see a keyboard mic tap or a voice typing permission error. If the keyboard closes without entering anything, you can type a count or check the keyboard’s settings.

For [Gboard](https://support.google.com/gboard/answer/9058584?hl=en), open **Android Settings → Apps → Gboard → Permissions → Microphone** and choose **Allow only while using the app**. Turn on **Voice typing** in Gboard’s settings. Try saying “twenty one” in a blank note, then try Counter again. The browser’s site permission is separate.

### Microphone help

On [the live site](https://ericpker.github.io/counter/), choose **Sounds → Start listening**. If there is no prompt, check for **Listening** and a moving sound meter first. The browser may already have permission.

If the mic is blocked and no prompt appears on Android, check the browser app first. Counter can [check for a reported block](https://developer.mozilla.org/en-US/docs/Web/API/Permissions/query) in some browsers. The website cannot tell which setting caused it.

1. In [Android Settings](https://support.mozilla.org/en-US/kb/how-manage-your-camera-and-microphone-permissions), open **Apps → Firefox → Permissions → Microphone** and allow access while using the app. For another browser, select its app instead. Check the phone’s **Microphone access** switch too.
2. Return to Counter, press **Start listening** and allow the site when prompted. A normal reload can clear a temporary block.
3. If still blocked in Firefox, open **Settings → Site settings** (called **Site permissions** in some versions). Choose **Microphone → Ask to allow**. Under **Exceptions**, check `ericpker.github.io` and remove any microphone block. Retry without clearing site data so you keep your count.

The same browser and site permissions apply to **Hands-free** and **Record**. For spoken numbers in Firefox for Android, try [Hands-free](#hands-free), [recording or opening a file](#record-or-open-audio), [keyboard dictation](#keyboard-dictation) or the [Android app](#android).

## Android

In **Actions → Build Counter APK**, open a successful main push or manual run and download `counter-debug-<short-sha>.apk` under **Artifacts**. The debug download expires after seven days. These builds are for testing. A different debug signing key may prevent an update. Record any important count before removing a previous install.

**Volume buttons** starts off. When enabled, the focused activity consumes volume key presses, repeats and releases. A hold changes the tally once. Button counting pauses while a dialog covers the counter, including during Hands-free and audio review. Turning off the switch, losing focus, locking the phone or switching apps returns control to Android. The next session starts with volume counting off.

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

**[Launch the live website](https://ericpker.github.io/counter/)**. You can start tapping without any setup.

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

For Firefox, install it with `node node_modules/playwright/cli.js install firefox` and run `node test/browser.mjs --firefox`. The browser tests use a temporary loopback address, synthetic sound, a working audio output (a silent sink works) and simulated speech results. They exercise Hands-free including interruptions, recording, download, file selection and decoding on the served site and portable file without downloading a model.

For a separate model check, use **Speech → Open file** with a short synthetic English WAV saying “twenty one”. In a fresh profile check that external requests begin only on **Download and read** or **Download model** and carry no audio. Confirm 21 and undo. Reload and reopen the file. Check the preview appears automatically. Repeat with silence and check the tally stays unchanged. Open **Speech settings**, remove the model and reopen the clip. Check that Counter asks before downloading again.

## Adding a counting language

Counter currently recognizes US English. A recognizer produces text. A language parser turns that text into an ordered list of numbers. Both clients use the same rules for checking a sequence, asking for confirmation and remembering the last accepted count.

1. Start with shared examples in [test/inputs.json](test/inputs.json). Cover number words, local digits, grouping, punctuation, ambiguous runs, jumps and phrases that must leave the total alone.
2. Use the [web](docs/english.js) and [Flutter](lib/english.dart) parsers as examples. Each parser receives the original text and handles its own spacing and number grammar. Reject the whole phrase with `null` if any part is unclear. Otherwise return `values` in order from 1 through 999,999. For one number that may represent a run, `split` gives the displayed `source`, whether the run uses individual `digits` and its `last` number. For example, English `99,100` can also end at 100.
3. If the language supports explicit additions, supply `parseAddition`. Return a `relative` flag and a list of unambiguous `terms`. Keep all calculation and sequence checks in the shared counting rules.
4. Pair the parser with the right recognizer. On the web, [select](docs/recognition.js) the locale, vocabulary, pinned model and distinct storage key together. Include the module in [the portable build](tool/standalone.mjs) and [browser tests](test/browser.mjs). On Android, match the [Flutter parser](lib/microphone.dart) to the [recognition, availability and download settings](platform/SpeechSettings.kt).
5. Match the [Android recording vocabulary](lib/english.dart) with the [browser vocabulary](docs/english.js). Update the language label, guidance and examples in both clients. Test a real recognition result as well as the shared text cases. Keep model downloads opt-in. Clear pending results and sequence history when switching languages.

## Phone checks

Start at 20 and try [Hands-free](#hands-free) on the phone. Check the preview through long pauses, Stop twice quickly, correct the last word and undo. Switch apps during a second attempt. Verify the microphone releases, the count stays put and listening does not resume. Repeat in Firefox on Android.

1. Start at zero. Tap twice. In the app, enable **Volume buttons**. Hold Up, release, press Up twice, then Down once. Expect 4 and unchanged audio volume. Repeat at minimum and maximum volume.
2. Switch away, use the keys for audio and return. Expect the tally and an off switch. Reopen, cancel Reset, then confirm it. Subtract should stop at zero.
3. In each client, start **Sounds** and make four separated taps. Try a continuous sound. Stop and verify the microphone indicator clears. Try denial, retry and switching away while listening.
4. In the app or a supported browser, reset to zero in **Ones**. Try **Speech → Quick phrase** with “one two three four”, check for 4 and tap Undo. Confirm you can cancel before a result, adjust manually and see Stop in portrait and landscape.
5. In Firefox for Android, try [keyboard dictation](#keyboard-dictation). The tally should stay unchanged until you confirm. Verify **Undo**, then switch to **Sounds**.
6. Select **Tens** in each client. Check two taps, a subtraction and two sound bursts. In the app repeat with volume keys. Try “ten twenty forty” and check the choice between 40 and 30.
7. Try [Speech → Record](#record-or-open-audio) in both clients. Pause for ten seconds between “ten”, “add another ten” and “add six”. Replay, check the proposal of 26 and edit “six” to “seven”. Set 27 and undo. Try “add six no wait seven” and check the words before deciding. On the web, save and reopen a clip. Interrupt a recording and verify mic release.
8. Switch back to **Ones**. In both clients, say “twenty eight, twenty nine, twenty, twenty one”. Check the warning and the unchanged total. Choose 31 and undo it. Try “ninety nine, one hundred, one hundred and one” and check for 101.
9. In the app, open **Speech settings**. Remove the recording model, cancel a download and try again. After installing, try Hands-free and Record in airplane mode. Turn airplane mode off. Check the reported status and Android shortcut, then return and use **Check again**. Confirm no recording starts. If you request offline English, check the status again when the download finishes.
