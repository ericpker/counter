# Counter roadmap

## First trial

- [x] Keep a local tally with a large add button, subtraction down to zero, confirmed reset, and a visible warning if saving fails.
- [x] Add a launcher icon and a matching website favicon.
- [x] Offer Android volume counting while the foreground switch is on. Consume repeats without adding extra counts.
- [x] Provide opt-in sound bursts and short English speech sessions on both clients. Check common examples with the same test inputs.
- [x] Provide a static site, a standalone HTML build, and an Android debug build workflow.
- [x] Verify the hosted Chrome checks, Gradle tests, APK download and HTTPS deployment.
- [x] Offer [keyboard dictation](README.md#keyboard-dictation) with a number preview, explicit confirmation and Undo. Show it by default when the browser lacks speech recognition. Explain Android app permissions before site permissions on a mic block.
- [x] Support [local recording and file recognition](README.md#record-or-open-audio) on the web. Keep recording, playback and saving independent of the optional model download. Preview the proposed number before applying it.
- [x] Put **Record** and **Open file** directly on the Speech screen. Read clips automatically after setup and ask before replacing a missing model.
- [x] Recognize English counts through 999,999. [Flag possible miscounts](README.md#check-a-possible-miscount) within a phrase and across accepted counts, then wait for a choice on both clients.
- [x] Manage the browser model from [Speech settings](README.md#speech-settings). Show the language, download size, storage location and installed status. Confirm removal and preserve the tally.
- [x] Provide Android Speech settings with an offline English status check and explicit download request where supported. Offer a system settings shortcut and manual directions.
- [x] Separate [language-specific parsing](README.md#adding-a-counting-language) from miscount checks in both clients. Exercise the same sequence checks with a test parser. US English remains the only enabled language.
- [x] Count by ones or tens with touch, keyboard, Android volume buttons and distinct sounds. Check spoken sequences with the selected step and review explicit [additions](README.md#totals-and-additions).
- [x] Let recordings span pauses for up to 90 seconds on both clients. Replay before applying, compare original words with corrections, and offer manual entry without downloading a model.
- [x] Add a separate optional Android English recording model with verified installation, cancellation, removal and on-device reading. Keep Android’s live speech service available for short counts.
- [x] Make [Hands-free](README.md#hands-free) the primary Speech action on both clients. Process a foreground stream locally, preview completed phrases and let the user check one transcript before applying. Keep the system service behind Quick phrase.
- [ ] Test Hands-free with real speech, pauses and background conversation on a phone. Check mic release on Stop, interruption and timeout, plus screen behavior and responsiveness. Check for dropped “add” and false counts. Try Android offline after setup.
- [ ] On a phone, try a long pause during “ten, add another ten, add six”, correct the last part, then Undo. Check the total stays unchanged for unclear corrections. Try two volume steps and four sound bursts in Tens. Verify the Android recording model offline and check cancellation during download and capture.
- [ ] Verify model management and a count across 99 on the Pixel in both clients. Check the device-specific speech provider, status updates and return from Android settings.
- [ ] Test **Speech → Record** on the Pixel. Save and reopen a clip on the web, try “twenty one” and “one two three four”, check recognition time and Undo, and verify mic release on interruption.
- [ ] Open the [live site](https://ericpker.github.io/counter/) in Firefox on Android. In **Speech**, tap the empty field and check the **No text yet** guidance. Try [keyboard dictation](README.md#keyboard-dictation), confirm 21 and undo. Retest **Sounds → Start listening** after the [microphone checks](README.md#microphone-help). Check denial, retry, an active meter and Stop.
- [ ] Run the [phone checks](README.md#phone-checks). Compare a 20-item tally by touch, by volume key and by distinct sounds. Note missed inputs, accidental doubles and speech transcription errors.

## After testing

Consider keeping tap and volume controls available alongside a single microphone control for voice or sound bursts. Decide whether manual presses survive a canceled speech draft before changing the layout.

Use the first trial to decide whether microphone sensitivity, additional counting patterns or a second volume mapping would improve accuracy. Preserve the instant tap workflow and keep microphone use optional.

## Language and model ideas

- Consider Spanish with its own counting rules, language selection and shared examples for web and Android. Check spoken sequences, particularly hundreds, repeats and jumps.
- Explore importing a compatible local model file. Define supported formats, size limits, integrity checks, storage isolation and removal before accepting user files. Keep every model download optional.
