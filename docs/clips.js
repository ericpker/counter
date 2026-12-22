import { Microphone } from './microphone.js';
import { clipSeconds, clipTooLong, readCount, speechLanguage } from './recognition.js';
import { hasStoredModel, setupModelSettings } from './models.js';
import { onStableClick, setupTranscript, showChoices } from './transcript.js';

function recordingName(type) {
    const format = type.split(';')[0];
    const extensions = { 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/webm': 'webm' };
    return 'counter.' + (extensions[format] || 'audio');
}

export function setupClips(parse, confirm, stopLive) {
    const el = id => document.getElementById(id);
    const dialog = el('clip');
    const record = el('record');
    const elapsed = el('elapsed');
    const open = el('openAudio');
    const file = el('audioFile');
    const status = el('clipStatus');
    const audio = el('playback');
    const save = el('saveAudio');
    const discard = el('discardClip');
    const info = el('downloadInfo');
    const read = el('readClip');
    const type = el('typeClip');
    const set = el('setClip');
    const alternative = el('alternativeClip');
    const canRecord = Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
    const hint = canRecord ? '' : 'Recording unavailable here. Open a file or use the live site.';
    let mic;
    let job;
    let timeout;
    let timer;
    let clip;
    let reading;
    const transcript = setupTranscript(el('clipTranscript'), parse, result => {
        reading = result;
        read.hidden = Boolean(reading);
        info.hidden = enabled || read.hidden;
        showChoices(reading, status, set, alternative);
    });

    // This hint survives reloads. The worker still checks the actual cache before a large download.
    const modelKey = speechLanguage.modelKey;
    let enabled = false;
    let temporary = false;

    function rememberModel(ready) {
        enabled = ready;
        try {
            if (ready) localStorage.setItem(modelKey, 'ready');
            else localStorage.removeItem(modelKey);
            temporary = false;
        } catch { temporary = true; }
    }

    setupModelSettings(rememberModel, stopLive);

    function stopRecording(message) {
        clearInterval(timer);
        elapsed.hidden = true;
        mic?.stop();
        mic = null;
        record.removeAttribute('data-active');
        record.textContent = 'Record';
        record.disabled = !canRecord;
        open.disabled = false;
        status.textContent = message;
    }

    function stopReading(message) {
        clearTimeout(timeout);
        job?.abort();
        job = null;
        type.hidden = false;
        info.hidden = enabled;
        read.textContent = enabled ? 'Read count' : 'Download and read';
        if (enabled) read.removeAttribute('aria-describedby');
        else read.setAttribute('aria-describedby', 'downloadInfo');
        status.textContent = message;
    }

    function clear() {
        // Another tab may have removed the model since the last preview.
        try {
            if (!temporary) enabled = localStorage.getItem(modelKey) === 'ready';
        } catch { /* Keep the preference in this page only. */ }
        stopRecording(hint);
        stopReading(hint);
        if (clip) {
            audio.pause();
            URL.revokeObjectURL(audio.src);
            audio.removeAttribute('src');
            audio.load();
            save.removeAttribute('href');
        }
        clip = reading = null;
        transcript.clear();
        file.value = '';
        read.disabled = false;
        alternative.hidden = set.hidden = read.hidden = el('clipPreview').hidden = true;
        el('clipSource').hidden = false;
    }

    function preview(blob, recorded) {
        if (!dialog.open || mic || clip) return;
        if (!blob.size || blob.size > 5_000_000) {
            status.textContent = 'Choose a nonempty audio file up to 5 MB.';
            return;
        }
        clip = blob;
        audio.src = URL.createObjectURL(blob);
        save.hidden = !recorded;
        if (recorded) {
            save.href = audio.src;
            save.download = recordingName(blob.type);
        }
        discard.textContent = recorded ? 'Record again' : 'Choose another';
        el('clipSource').hidden = true;
        el('clipPreview').hidden = read.hidden = false;
        status.textContent = recorded ? 'Save a copy to keep it after closing.' : '';
        read.focus();
        if (enabled) readAudio();
    }

    function toggleRecording() {
        if (!canRecord || document.hidden || !dialog.open || clip) return;
        if (mic) {
            if (!record.hasAttribute('data-active')) return stopRecording('Canceled.');
            record.disabled = true;
            status.textContent = 'Finishing recording…';
            mic.finishRecording();
            return;
        }
        open.disabled = true;
        record.textContent = 'Cancel';
        status.textContent = 'Waiting for microphone…';
        mic = new Microphone({
            ready() {
                record.setAttribute('data-active', '');
                record.textContent = 'Stop';
                status.textContent = 'Recording… Pauses are fine. Tap Stop when done.';
                const started = performance.now();
                function tick() {
                    const seconds = Math.floor((performance.now() - started) / 1000);
                    elapsed.textContent = Math.min(seconds, clipSeconds) + ' / ' + clipSeconds + ' s';
                }
                tick();
                timer = setInterval(tick, 1000);
                elapsed.hidden = false;
            },
            end(message, blob) {
                stopRecording(message);
                if (blob) preview(blob, true);
            },
        });
        mic.start('record');
    }
    el('recordClip').addEventListener('click', () => {
        stopLive();
        clear();
        dialog.showModal();
        toggleRecording();
        (canRecord ? record : open).focus();
    });
    el('chooseClip').addEventListener('click', () => {
        stopLive();
        file.click();
    });
    record.addEventListener('click', toggleRecording);
    open.addEventListener('click', () => file.click());
    file.addEventListener('change', () => {
        const selected = file.files[0];
        file.value = '';
        if (!selected || el('clipTools').hidden) return;
        clear();
        if (!dialog.open) dialog.showModal();
        preview(selected, false);
    });
    audio.addEventListener('error', () => {
        if (clip && audio.error && !job && !transcript.active) {
            status.textContent = 'Cannot play this file. Try reading it or choose a WAV file.';
        }
    });
    audio.addEventListener('durationchange', () => {
        // Some streaming formats report Infinity. Check the decoded duration too.
        if (clip && clipTooLong(audio.duration)) {
            read.disabled = true;
            stopReading('Choose a clip up to ' + clipSeconds + ' seconds long.');
        }
    });

    async function readAudio() {
        if (job) return stopReading('Canceled. Your clip is still here.');
        if (!clip || document.hidden) return;
        transcript.clear();
        reading = null;
        type.hidden = true;
        audio.pause();
        const request = job = new AbortController();
        timeout = setTimeout(() => stopReading('Recognition timed out. Retry or type the count.'), 120000);
        read.textContent = 'Cancel';
        status.textContent = 'Checking audio…';
        try {
            // A full localStorage can still allow reads. In a temporary session
            // check for removal directly before fetching the runtime.
            if (enabled && temporary && !await hasStoredModel()) {
                if (request.signal.aborted) return;
                rememberModel(false);
                return stopReading('The saved model is missing. Download it again to continue.');
            }
            request.signal.throwIfAborted();
            const text = await readCount(clip, {
                signal: request.signal,
                download: !enabled,
                progress(message) {
                    if (!request.signal.aborted) status.textContent = message;
                },
            });
            if (request.signal.aborted) return;
            if (text === null || !enabled) rememberModel(text !== null);
            if (text === null) return stopReading('The saved model is missing. Download it again to continue.');
            stopReading('');
            type.hidden = true;
            el('clipLabel').textContent = 'Edit transcript';
            el('clipHelp').hidden = false;
            transcript.show(text);
            // A second Enter must never commit a reading just as recognition finishes.
            status.focus();
        } catch (error) {
            if (!request.signal.aborted) stopReading(error.message);
        }
    }
    read.addEventListener('click', readAudio);
    type.addEventListener('click', () => {
        type.hidden = true;
        el('clipLabel').textContent = 'Enter count';
        el('clipHelp').hidden = true;
        transcript.show('');
        status.textContent = 'Type a total or “add 6”.';
        el('clipPhrase').focus();
    });
    function chooseNumber(number) {
        if (!reading || number === null || !dialog.open || document.hidden) return;
        const result = reading;
        close();
        confirm(result, number);
    }
    onStableClick(set, () => reading, () => chooseNumber(reading?.last));
    onStableClick(alternative, () => reading, () => chooseNumber(reading?.alternative));
    discard.addEventListener('click', () => {
        if (save.hidden) {
            file.click();
            return;
        }
        clear();
        toggleRecording();
        record.focus();
    });
    function close() {
        clear();
        dialog.close();
    }
    el('closeClip').addEventListener('click', close);
    dialog.addEventListener('cancel', event => {
        event.preventDefault();
        close();
    });
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden || !dialog.open) return;
        audio.pause();
        if (mic) stopRecording('Recording interrupted. Try again.');
        if (job) stopReading('Reading stopped. Try again.');
    });
    window.addEventListener('pagehide', () => {
        if (dialog.open) close();
    });
    return rememberModel;
}
