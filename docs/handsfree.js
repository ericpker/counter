import { SpeechStream } from './stream.js';
import { unavailable } from './microphone.js';
import { installModel } from './recognition.js';
import { hasStoredModel } from './models.js';
import { onStableClick, setupTranscript, showChoices } from './transcript.js';

export function setupHandsFree({ parse, confirm, stopLive, rememberModel, total }) {
    const el = id => document.getElementById(id);
    const dialog = el('streamDialog');
    const actions = dialog.querySelector('fieldset');
    const status = el('streamStatus');
    const start = el('startStream');
    const stop = el('stopStream');
    const download = el('downloadStream');
    const info = el('streamInfo');
    const live = el('streamLive');
    const elapsed = el('streamTime');
    const output = el('streamTotal');
    const set = el('setStream');
    const alt = el('alternativeStream');
    const issue = el('streamIssue');
    let task, stream, timer, wakeLock, reading, guard;
    let words = '';
    const editor = setupTranscript(el('streamTranscript'), parse, result => {
        reading = result;
        // Scrolling to the buttons on each edit can push the caret behind the keyboard.
        showChoices(reading, issue, set, alt, { scrollToChoices: false });
    });

    async function checkModel(install = false) {
        const job = task = new AbortController();
        start.hidden = download.hidden = info.hidden = true;
        status.textContent = install ? 'Downloading English…' : 'Checking English model…';
        const timeout = setTimeout(() => {
            if (task !== job) return;
            task = null;
            job.abort();
            status.textContent = 'Model setup timed out. Close and try again.';
        }, 120000);
        try {
            if (install) await installModel(job.signal);
            if (job.signal.aborted) return;
            const ready = await hasStoredModel();
            if (job !== task) return;
            rememberModel(ready);
            start.hidden = !ready;
            download.hidden = info.hidden = ready;
            status.textContent = !ready && install ? 'Could not save the model. Check Speech settings.' : '';
        } catch {
            if (job !== task) return;
            status.textContent = install ? 'Download failed. Check your connection and storage, then retry.'
                : 'Model storage unavailable. Check Speech settings or use the keyboard.';
            download.hidden = info.hidden = !install;
        } finally {
            clearTimeout(timeout);
            if (task === job) task = null;
        }
    }

    function releaseScreen() {
        clearInterval(timer);
        elapsed.textContent = '';
        wakeLock?.release().catch(() => {});
        wakeLock = null;
    }

    async function keepScreenOn(session) {
        if (!navigator.wakeLock) return;
        try {
            const lock = await navigator.wakeLock.request('screen');
            if (session === stream && !stop.disabled) wakeLock = lock;
            else await lock.release();
        } catch { /* Battery saver can override this request. */ }
    }

    function enableActions() {
        clearTimeout(guard);
        actions.disabled = false;
    }

    function finish() {
        if (!stream || stop.disabled || stop.hidden) return;
        releaseScreen();
        stop.disabled = true;
        status.textContent = 'Checking the last words…';
        stream.finish();
    }

    function review(message) {
        releaseScreen();
        stream = null;
        const listened = !stop.hidden;
        stop.hidden = live.hidden = true;
        el('streamPartial').textContent = '';
        if (listened) {
            // Stop can finish between taps, or just as the user reaches for it.
            // Guard the new actions even when a disconnect ended the session.
            actions.disabled = true;
            guard = setTimeout(enableActions, 500);
            status.textContent = message ? message + ' Some words may be missing.'
                : words ? 'Check before saving.' : 'No words recognized. Type a count or cancel and retry.';
            editor.show(words);
        } else {
            status.textContent = message || 'Could not start listening. Try again.';
            start.hidden = el('streamIntro').hidden = false;
        }
        dialog.scrollTop = 0;
        el('streamBody').scrollTop = 0;
        status.focus({ preventScroll: true });
    }

    function recent(text) {
        return text.length > 95 ? '…' + text.slice(-94) : text;
    }

    function showPreview() {
        const reading = words && parse(words);
        output.value = !words ? total() : reading ? reading.last : '—';
        output.style.setProperty('--digits', output.value.length);
        let hint = 'Say “add ten” or start counting.';
        if (reading) hint = reading.warning || recent(reading.calculation || 'Starts a new total.');
        else if (words) hint = 'Keep going or edit the words after Stop.';
        el('streamHint').textContent = hint;
        el('streamHeard').textContent = recent(words);
    }

    function listen() {
        if (stream || !dialog.open || document.hidden || start.hidden) return;
        start.hidden = true;
        status.textContent = 'Starting…';
        const attempt = stream = new SpeechStream({
            progress(message) { status.textContent = message; },
            ready() {
                if (document.hidden || !document.hasFocus()) return interrupt();
                el('streamIntro').hidden = true;
                stop.hidden = stop.disabled = live.hidden = false;
                showPreview();
                status.textContent = 'Listening';
                el('streamBody').scrollTop = 0;
                stop.focus();
                keepScreenOn(attempt);
                const began = performance.now();
                function tick() {
                    const seconds = Math.floor((performance.now() - began) / 1000);
                    if (seconds >= 900) return finish();
                    elapsed.textContent = Math.floor(seconds / 60) + ':' +
                        String(seconds % 60).padStart(2, '0') + ' / 15:00';
                }
                tick();
                timer = setInterval(tick, 1000);
            },
            // Only endpoints can advance the preview. Partials replace one another.
            partial(text) { el('streamPartial').textContent = text ? 'Hearing “' + text.slice(-65) + '”' : ''; },
            segment(text) {
                words = (words + ' ' + text).trim();
                showPreview();
            },
            end: review,
        });
        attempt.start();
    }

    function interrupt() {
        if (!stream) return;
        stream.cancel();
        review('Listening interrupted.');
    }

    function close() {
        enableActions();
        task?.abort();
        task = null;
        stream?.cancel();
        stream = null;
        releaseScreen();
        words = '';
        reading = null;
        editor.clear();
        set.hidden = alt.hidden = live.hidden = stop.hidden = true;
        start.hidden = download.hidden = info.hidden = true;
        el('streamIntro').hidden = false;
        el('streamHeard').textContent = el('streamPartial').textContent = '';
        el('streamHint').textContent = issue.textContent = status.textContent = '';
        output.value = '';
        dialog.close();
    }

    function choose(number) {
        if (!reading || number === null || !dialog.open || document.hidden) return;
        const result = reading;
        close();
        confirm(result, number);
    }

    el('handsFree').addEventListener('click', () => {
        if (document.hidden || dialog.open) return;
        stopLive();
        el('streamExample').textContent = 'Say “add ten” to add to ' + total() +
            '. Start with a number for a new total. Stop to check your words.';
        dialog.showModal();
        const reason = unavailable('stream');
        if (reason) status.textContent = reason;
        else if (!window.Worker || !window.WebAssembly || !('integrity' in Request.prototype)) {
            status.textContent = 'Local recognition unavailable here. Use a recent browser or try typing.';
        } else checkModel();
    });
    start.addEventListener('click', listen);
    stop.addEventListener('click', finish);
    download.addEventListener('click', () => checkModel(true));
    onStableClick(set, () => reading, () => choose(reading?.last));
    onStableClick(alt, () => reading, () => choose(reading?.alternative));
    el('cancelStream').addEventListener('click', close);
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) interrupt(); });
    window.addEventListener('blur', () => { if (!stop.hidden) interrupt(); });
    window.addEventListener('pagehide', () => { if (dialog.open) close(); });
}
