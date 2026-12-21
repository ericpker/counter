# Working on Counter

Read README.md and ROADMAP.md before editing. Keep one local total per client and make touch usable without microphone permissions. Require an explicit action to start capture. Stop on interruptions and discard late callbacks. Keep the Android volume switch off by default and release it on focus loss.

The website is served directly from docs/. Keep its static and single-file builds equivalent. Keep Android sources in platform/ and lib/, and regenerate the ignored runner with tool/android.sh. Use the shared test/inputs.json cases when changing sound or number handling. Exercise both clients for any behavior change they share.

Reproduce a relevant failure first when possible. Test the affected transition, recovery and adjacent controls. Use disposable counts and synthetic audio. Have another agent review and exercise changes independently. Report browser, widget, Android build and physical device checks separately. Keep audio, credentials, generated output and personal metadata out of Git.
