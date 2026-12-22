import { Microphone } from './microphone.js';
import { spokenTotal } from './inputs.js';
import { readCount } from './recognition.js';

function recordingName(type) {
    const format = type.split(';')[0];
    const extensions = { 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/webm': 'webm' };
    return 'counter.' + (extensions[format] || 'audio');
}

export function setupClips(confirm) {
    const el = id => document.getElementById(id);
    const dialog = el('clip');
    const record = el('record');
    const open = el('openAudio');
    const file = el('audioFile');
    const status = el('clipStatus');
    const audio = el('playback');
    const save = el('saveAudio');
    const discard = el('discardClip');
    const read = el('readClip');
    const set = el('setClip');
    const canRecord = Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
    const hint = canRecord ? '' : 'Recording unavailable here. Open a file or use the live site.';
    let mic;
    let job;
    let timeout;
    let clip;
    let number;

    function stopRecording(message) {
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
        read.textContent = 'Read count';
        status.textContent = message;
    }

    function clear() {
        stopRecording(hint);
        stopReading(hint);
        if (clip) {
            audio.pause();
            URL.revokeObjectURL(audio.src);
            audio.removeAttribute('src');
            audio.load();
            save.removeAttribute('href');
        }
        clip = number = null;
        file.value = '';
        read.disabled = false;
        set.hidden = read.hidden = el('clipPreview').hidden = true;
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
        discard.textContent = recorded ? 'Discard' : 'Choose another';
        el('clipSource').hidden = true;
        el('clipPreview').hidden = read.hidden = false;
        status.textContent = recorded ? 'Save a copy to keep it after closing.' : '';
        read.focus();
    }

    record.addEventListener('click', () => {
        if (document.hidden || !dialog.open || clip) return;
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
                status.textContent = 'Recording… Stops after 15 seconds.';
            },
            end(message, blob) {
                stopRecording(message);
                if (blob) preview(blob, true);
            },
        });
        mic.start('record');
    });
    open.addEventListener('click', () => file.click());
    file.addEventListener('change', () => {
        const selected = file.files[0];
        file.value = '';
        if (selected) preview(selected, false);
    });
    audio.addEventListener('error', () => {
        if (clip && audio.error && !job && number === null) {
            status.textContent = 'Cannot play this file. Try reading it or choose a WAV file.';
        }
    });
    audio.addEventListener('durationchange', () => {
        // Some streaming formats report Infinity. Check the decoded duration too.
        if (clip && Number.isFinite(audio.duration) && audio.duration > 30) {
            read.disabled = true;
            stopReading('Choose a clip up to 30 seconds long.');
        }
    });

    read.addEventListener('click', async () => {
        if (job) return stopReading('Canceled. Your clip is still here.');
        if (!clip || document.hidden) return;
        audio.pause();
        const request = job = new AbortController();
        timeout = setTimeout(() => stopReading('Recognition timed out. Retry or type the count.'), 120000);
        read.textContent = 'Cancel';
        status.textContent = 'Checking audio…';
        try {
            const text = await readCount(clip, request.signal, message => {
                if (!request.signal.aborted) status.textContent = message;
            });
            if (request.signal.aborted) return;
            number = spokenTotal(text);
            if (number === null) {
                stopReading('No clear count. Try a short English number from 1 to 99.');
                return;
            }
            stopReading('Heard “' + text + '”. Check the number before setting it.');
            set.textContent = 'Set to ' + number;
            read.hidden = true;
            set.hidden = false;
            set.focus();
        } catch (error) {
            if (!request.signal.aborted) stopReading(error.message);
        }
    });
    set.addEventListener('click', () => {
        if (number === null || !dialog.open || document.hidden) return;
        const result = number;
        close();
        confirm(result);
    });
    discard.addEventListener('click', () => {
        clear();
        (canRecord ? record : open).focus();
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
    return () => {
        clear();
        dialog.showModal();
    };
}
