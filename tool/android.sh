#!/usr/bin/env bash
# Generate the Android runner in isolation. Keep local edits on subsequent runs.
set -euo pipefail
cd "$(dirname "$0")/.."
src=app/src/main
kotlin=$src/kotlin/dev/ericpker/counter
tests=app/src/test/kotlin/dev/ericpker/counter
if [[ ! -e android ]]; then
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  flutter create --no-pub --org dev.ericpker --project-name counter \
    --platforms=android "$tmp/counter"
  runner="$tmp/counter/android"
  python3 - "$runner/$src/AndroidManifest.xml" <<'PY'
from pathlib import Path
import sys

manifest = Path(sys.argv[1])
text = manifest.read_text()
label = 'android:label="counter"'
if any(text.count(tag) != 1 for tag in (label, '<application', '<queries>')):
    raise SystemExit('Check the Android manifest template.')
text = text.replace(label, 'android:label="Counter" android:allowBackup="false"')
text = text.replace('<application', '''<uses-permission android:name="android.permission.RECORD_AUDIO"/>
    <uses-permission android:name="android.permission.INTERNET"/>
    <uses-feature android:name="android.hardware.microphone" android:required="false"/>
    <application''')
text = text.replace('<queries>', '''<queries>
        <intent>
            <action android:name="android.speech.RecognitionService"/>
        </intent>''')
manifest.write_text(text)
PY
  test -f "$runner/$kotlin/MainActivity.kt"
  cp platform/*.kt "$runner/$kotlin/"
  mkdir -p "$runner/$tests"
  cp tool/*Test.kt "$runner/$tests/"
  cat >> "$runner/app/build.gradle.kts" <<'GRADLE'

dependencies {
    implementation("com.alphacephei:vosk-android:0.3.75@aar")
    implementation("net.java.dev.jna:jna:5.18.1@aar")
    testImplementation("junit:junit:4.13.2")
}
GRADLE
  cp -R "$runner" android
fi
for source in platform/*.kt tool/*Test.kt; do
  target=$kotlin
  if [[ $source == tool/* ]]; then target=$tests; fi
  cmp -s "$source" "android/$target/${source##*/}" || {
    echo 'Android source differs. Preserve local edits, move android/ aside and rerun.' >&2
    exit 1
  }
done
python3 tool/install_icon.py
