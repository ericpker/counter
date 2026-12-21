# Counter roadmap

## First trial

- [x] Keep a local tally with a large add button, subtraction down to zero, confirmed reset, and a visible warning if saving fails.
- [x] Add a launcher icon and a matching website favicon.
- [x] Offer Android volume counting while the foreground switch is on. Consume repeats without adding extra counts.
- [x] Provide opt-in sound bursts and short English speech sessions on both clients. Check common examples with the same test inputs.
- [x] Provide a static site, a standalone HTML build, and an Android debug build workflow.
- [ ] Verify the hosted Chrome checks, Gradle tests and APK download. Open the HTTPS site on a phone.
- [ ] Run the [phone checks](README.md#phone-checks). Compare a 20-item tally by touch, by volume key and by distinct sounds. Note missed inputs, accidental doubles and speech transcription errors.

## After testing

Use the first trial to decide whether microphone sensitivity, broader number support or a second volume mapping would improve accuracy. Preserve the instant tap workflow and keep microphone use optional.
