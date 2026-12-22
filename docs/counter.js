import { CountSequence } from './inputs.js';
import { speechLanguage } from './recognition.js';
import { Microphone, micBlocked, unavailable } from './microphone.js';
import { setupClips } from './clips.js';
import { setupHandsFree } from './handsfree.js';
import { setupTranscript, showChoices } from './transcript.js';

const byId = id => document.getElementById(id);
const add = byId('add');
const subtract = byId('subtract');
const reset = byId('reset');
const total = byId('total');
const dialog = byId('resetDialog');
const clipTools = byId('clipTools');
const clip = byId('clip');
const methods = document.querySelectorAll('[data-mode]');
const steps = document.querySelectorAll('[data-step]');
const mic = byId('mic');
const listen = byId('listen');
const keyboard = byId('keyboard');
const dictate = byId('dictate');
const phrase = byId('phrase');
const apply = byId('apply');
const review = byId('review');
const issue = byId('issue');
const lastNumber = byId('lastNumber');
const projected = byId('projected');
const sequence = new CountSequence(speechLanguage.parse, speechLanguage.parseAddition);
const live = setupTranscript(byId('liveTranscript'), parseCount, showReview);
let pending = null;
const guide = byId('guide');
const status = byId('status');
const undo = byId('undo');
const level = byId('level');
const storage = byId('storage');
const key = 'counter.total.v1';
const typingGuide = 'Use Record for long pauses. Type a total (1–999,999) or “add 6”, or use your keyboard’s mic.';
const dictationHelp = /Android/i.test(navigator.userAgent)
    ? 'For Gboard, check Android Settings → Apps → Gboard → Permissions → Microphone. You can also type.'
    : 'Check your keyboard’s mic access and voice typing settings. You can also type.';
let mode = 'tap';
let session = null;
let permissionCheck = null;
let previous = null;
let count = 0;
let canSave = true;

function render() {
    total.value = String(count);
    total.style.setProperty('--digits', total.value.length);
    add.disabled = count > Number.MAX_SAFE_INTEGER - sequence.step;
    subtract.disabled = reset.disabled = count === 0;
}

function setStep(step) {
    if (session) stop();
    clearDraft();
    sequence.step = step;
    for (const button of steps) button.setAttribute('aria-pressed', Number(button.dataset.step) === step);
    const units = step === 10 ? 'ten' : 'one';
    add.setAttribute('aria-label', 'Add ' + units);
    add.textContent = step === 10 ? '+10' : '';
    subtract.dataset.stepSize = step;
    subtract.querySelector('span').textContent = 'Subtract ' + units;
    subtract.setAttribute('aria-label', 'Subtract ' + units);
    render();
    if (!mic.hidden) showControls(!dictate.hidden);
}

function load() {
    try {
        const saved = localStorage.getItem(key);
        const n = Number(saved);
        if (saved !== null && (!Number.isSafeInteger(n) || n < 0 || String(n) !== saved)) {
            throw Error('Invalid stored total');
        }
        count = n;
    } catch {
        canSave = false;
        storage.textContent = 'Storage unavailable. This tally lasts until you leave.';
        storage.hidden = false;
    }
    setStep(1);
}

function change(n, reading = null) {
    if (!Number.isSafeInteger(n) || n < 0 || dialog.open) return;
    if (mode === 'speech') {
        if (session) stop();
        clearDraft();
    }
    if (reading) sequence.accept(reading, n);
    else sequence.clear();
    if (previous !== null) {
        previous = null;
        status.textContent = '';
        undo.hidden = true;
    }
    count = n;
    render();
    if (!canSave) return;
    try {
        localStorage.setItem(key, String(n));
        storage.hidden = true;
    } catch {
        storage.textContent = 'Could not save. Keep this page open.';
        storage.hidden = false;
    }
}

function applySpeech(reading, number) {
    if (number === count) {
        clearDraft();
        sequence.accept(reading, number);
        return;
    }
    const before = count;
    change(number, reading);
    previous = before;
    undo.hidden = false;
}

function parseCount(text) {
    return sequence.read(text, count);
}

function showReview(reading) {
    pending = live.active || reading?.warning ? reading : null;
    review.hidden = !live.active && !pending;
    apply.hidden = Boolean(pending);
    if (review.hidden) issue.textContent = '';
    else showChoices(pending, issue, lastNumber, projected);
}

function clearDraft() {
    live.clear();
    showReview(null);
    phrase.value = '';
    phrase.removeAttribute('aria-invalid');
    if (!dictate.hidden) guide.textContent = typingGuide;
    apply.disabled = true;
    apply.textContent = 'Set total';
    status.textContent = '';
}

function stop(message = '') {
    permissionCheck = null;
    session?.stop();
    session = null;
    listen.removeAttribute('data-active');
    listen.textContent = mode === 'speech' ? 'Quick phrase' : 'Start listening';
    level.hidden = true;
    level.value = 0;
    status.textContent = message;
}

async function checkPermission() {
    // This hint never requests access or delays a press of Start.
    try {
        const check = navigator.permissions?.query({ name: 'microphone' });
        permissionCheck = check;
        const permission = await check;
        if (check !== permissionCheck || !permission) return;
        if (permission.state === 'denied') {
            status.textContent = micBlocked;
            mic.scrollIntoView({ block: 'nearest' });
        } else if (status.textContent === micBlocked) {
            status.textContent = '';
        }
    } catch {
        // Some browsers support recording but cannot query the microphone permission.
    }
}

function showControls(useKeyboard = false) {
    const reason = unavailable(mode);
    const typing = mode === 'speech' && (useKeyboard || Boolean(reason));
    keyboard.hidden = mode !== 'speech' || Boolean(reason);
    keyboard.textContent = typing ? 'Use browser mic' : 'Use keyboard';
    dictate.hidden = !typing;
    listen.textContent = mode === 'speech' ? 'Quick phrase' : 'Start listening';
    listen.hidden = typing || Boolean(reason);
    if (typing) {
        guide.textContent = typingGuide;
    } else if (reason) {
        guide.textContent = reason;
    } else if (mode === 'sounds') {
        guide.textContent = 'Each distinct sound adds ' + sequence.step + '. Audio stays on your device.';
        checkPermission();
    } else {
        const example = sequence.step === 10 ? 'Count “ten, twenty, thirty”' : 'Say “twenty one” for 21';
        guide.textContent = example + ' or “add 6”. Hands-free listens locally. Quick phrase may send audio to a speech service.';
    }
    mic.scrollIntoView({ block: 'nearest' });
}

function choose(next) {
    if (mode === next) return;
    stop();
    clearDraft();
    sequence.clear();
    previous = null;
    undo.hidden = true;
    mode = next;
    clipTools.hidden = mode !== 'speech';
    for (const button of methods) button.setAttribute('aria-pressed', button.dataset.mode === mode);
    mic.hidden = mode === 'tap';
    if (mic.hidden) dictate.hidden = true;
    else showControls();
}

function start() {
    if (document.hidden || dialog.open || clip.open || mic.hidden || listen.hidden) return;
    permissionCheck = null;
    clearDraft();
    previous = null;
    undo.hidden = true;
    status.textContent = mode === 'sounds' ? 'Waiting for microphone…' : 'Starting…';
    listen.textContent = 'Stop';
    listen.setAttribute('data-active', '');
    session = new Microphone({
        granted() {
            status.textContent = 'Mic on. Starting audio…';
        },
        ready() {
            status.textContent = 'Listening…';
            level.hidden = mode !== 'sounds';
        },
        hit: increment,
        level: value => { level.value = value; },
        end(message, text) {
            stop(message);
            if (text !== undefined) {
                const reading = parseCount(text);
                if (!reading || reading.warning || reading.calculation || sequence.step === 10) {
                    live.show(text);
                    issue.focus({ preventScroll: true });
                    review.scrollIntoView({ block: 'nearest' });
                    return;
                }
                applySpeech(reading, reading.last);
                status.textContent = 'Heard “' + text + '”. Set to ' + reading.last + '.';
            }
            // A multi-line error can push the retry button below a short screen.
            mic.scrollIntoView({ block: 'nearest' });
        },
    });
    session.start(mode);
}

function increment() {
    change(count + sequence.step);
}

load();
for (const button of steps) button.addEventListener('click', () => {
    const step = Number(button.dataset.step);
    if (step !== sequence.step) setStep(step);
});
add.addEventListener('click', increment);
subtract.addEventListener('click', () => change(Math.max(0, count - sequence.step)));
reset.addEventListener('click', () => {
    if (session) stop();
    if (!review.hidden) clearDraft();
    byId('confirm').textContent = 'Your total of ' + count + ' will go back to zero.';
    dialog.returnValue = 'cancel';
    dialog.showModal();
});
dialog.addEventListener('close', () => {
    if (dialog.returnValue === 'reset') {
        change(0);
        add.focus();
    }
});
for (const button of methods) button.addEventListener('click', () => choose(button.dataset.mode));
// If the recognizer ends during a press on Stop, releasing must not start a new session.
let pressedSession;
listen.addEventListener('pointerdown', () => { pressedSession = session; });
listen.addEventListener('keydown', event => {
    if (!event.repeat && [' ', 'Enter'].includes(event.key)) pressedSession = session;
});
listen.addEventListener('click', () => {
    const stale = pressedSession && pressedSession !== session;
    pressedSession = null;
    if (!stale) session ? stop() : start();
});
function stopLive() {
    if (session) stop();
    if (live.active) clearDraft();
}
const rememberModel = setupClips(parseCount, confirmTotal, stopLive);
setupHandsFree({ parse: parseCount, confirm: confirmTotal, stopLive, rememberModel, total: () => count });
keyboard.addEventListener('click', () => {
    stop();
    clearDraft();
    showControls(dictate.hidden);
    if (!dictate.hidden) phrase.focus();
});
function previewCount(event) {
    if (dictate.hidden || document.hidden) {
        phrase.value = '';
        return;
    }
    // A keyboard's mic permission is private to that app. Report only what arrived here.
    const empty = !phrase.value.trim();
    const reading = event.isComposing ? null : parseCount(phrase.value);
    const invalid = !empty && !event.isComposing && reading === null;
    phrase.setAttribute('aria-invalid', String(invalid));
    apply.disabled = !reading || Boolean(reading.warning);
    apply.textContent = apply.disabled ? 'Set total' : 'Set to ' + reading.last;
    status.textContent = empty ? 'No text yet.' : invalid ? 'Try a total or “add 6”.' : reading?.calculation || '';
    const hint = empty ? dictationHelp : typingGuide;
    if (guide.textContent !== hint) guide.textContent = hint;
    showReview(reading);
    // Error messages and equations can move the confirmation below a short screen.
    (review.hidden ? dictate : review).scrollIntoView({ block: 'nearest' });
}
phrase.addEventListener('focus', event => {
    if (!phrase.value) previewCount(event);
});
phrase.addEventListener('input', previewCount);
phrase.addEventListener('compositionend', previewCount);
function confirmTotal(reading, number) {
    if (!reading || number === null || document.hidden || dialog.open || clip.open || mode !== 'speech') return;
    applySpeech(reading, number);
    status.textContent = 'Set to ' + number + '.';
    if (undo.hidden) phrase.blur();
    else undo.focus({ preventScroll: true });
    mic.scrollIntoView({ block: 'nearest' });
}
dictate.addEventListener('submit', event => {
    event.preventDefault();
    if (dictate.hidden || apply.disabled) return;
    const reading = parseCount(phrase.value);
    if (reading && !reading.warning) confirmTotal(reading, reading.last);
});
lastNumber.addEventListener('click', () => confirmTotal(pending, pending?.last));
projected.addEventListener('click', () => confirmTotal(pending, pending?.alternative));
byId('cancelCount').addEventListener('click', () => {
    clearDraft();
    if (dictate.hidden) listen.focus();
    else phrase.focus();
});
undo.addEventListener('click', () => {
    if (previous !== null) change(previous);
    if (dictate.hidden) listen.focus();
    else phrase.focus();
});
document.addEventListener('keydown', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    if (event.repeat) event.preventDefault();
    else if (event.key === ' ' && event.target === document.body && !document.querySelector('dialog[open]')) {
        event.preventDefault();
        add.click();
    }
});
function leave() {
    permissionCheck = null;
    if (mode === 'speech' && (dictate.hidden || phrase.value)) clearDraft();
    if (session) stop('Listening stopped.');
}
document.addEventListener('visibilitychange', () => {
    if (document.hidden) leave();
    else if (mode === 'sounds' && !listen.hidden && !session) checkPermission();
});
window.addEventListener('pagehide', leave);
