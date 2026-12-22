import { spokenTotal } from './inputs.js';
import { Microphone, micBlocked, unavailable } from './microphone.js';
import { setupClips } from './clips.js';

const byId = id => document.getElementById(id);
const add = byId('add');
const subtract = byId('subtract');
const reset = byId('reset');
const total = byId('total');
const dialog = byId('resetDialog');
const openClip = byId('openClip');
const clip = byId('clip');
const methods = document.querySelectorAll('[data-mode]');
const mic = byId('mic');
const listen = byId('listen');
const keyboard = byId('keyboard');
const dictate = byId('dictate');
const phrase = byId('phrase');
const apply = byId('apply');
const guide = byId('guide');
const status = byId('status');
const undo = byId('undo');
const level = byId('level');
const storage = byId('storage');
const key = 'counter.total.v1';
const typingGuide = 'Tap the field to type or use your keyboard’s mic. Check the last number (1–99) before setting it.';
const dictationHelp = /Android/i.test(navigator.userAgent)
    ? 'Type or dictate 1–99. For Gboard, check Android Settings → Apps → Gboard → Permissions → Microphone.'
    : 'Type or dictate 1–99. Check your keyboard’s mic access and voice typing settings.';
let mode = 'tap';
let session = null;
let permissionCheck = null;
let previous = null;
let count = 0;
let canSave = true;

function render() {
    total.value = String(count);
    total.style.setProperty('--digits', total.value.length);
    add.disabled = count >= Number.MAX_SAFE_INTEGER;
    subtract.disabled = reset.disabled = count === 0;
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
    render();
}

function change(n) {
    if (!Number.isSafeInteger(n) || n < 0 || dialog.open) return;
    if (mode === 'speech' && session) stop();
    if (!dictate.hidden) clearDraft();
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

function applySpeech(number) {
    if (number === count) return;
    const before = count;
    change(number);
    previous = before;
    undo.hidden = false;
}

function clearDraft() {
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
    listen.textContent = 'Start listening';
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
    openClip.hidden = mode !== 'speech';
    keyboard.textContent = typing ? 'Use browser mic' : 'Use keyboard';
    dictate.hidden = !typing;
    listen.hidden = typing || Boolean(reason);
    if (typing) {
        guide.textContent = typingGuide;
    } else if (reason) {
        guide.textContent = reason;
    } else if (mode === 'sounds') {
        guide.textContent = 'Press Start listening to count distinct sounds. Audio stays on your device.';
        checkPermission();
    } else {
        guide.textContent = 'Say “twenty one” for 21. The last English number (1–99) sets the total. Your browser may send audio to a speech service.';
    }
    mic.scrollIntoView({ block: 'nearest' });
}

function choose(next) {
    if (mode === next) return;
    stop();
    clearDraft();
    previous = null;
    undo.hidden = true;
    mode = next;
    for (const button of methods) button.setAttribute('aria-pressed', button.dataset.mode === mode);
    mic.hidden = mode === 'tap';
    if (mic.hidden) dictate.hidden = true;
    else showControls();
}

function start() {
    if (document.hidden || dialog.open || clip.open || mic.hidden || listen.hidden) return;
    permissionCheck = null;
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
        hit: () => change(count + 1),
        level: value => { level.value = value; },
        end(message, number) {
            stop(message);
            if (number !== undefined) applySpeech(number);
            // A multi-line error can push the retry button below a short screen.
            mic.scrollIntoView({ block: 'nearest' });
        },
    });
    session.start(mode);
}

load();
add.addEventListener('click', () => change(count + 1));
subtract.addEventListener('click', () => change(count - 1));
reset.addEventListener('click', () => {
    if (session) stop();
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
listen.addEventListener('click', () => session ? stop() : start());
const showClips = setupClips(confirmTotal);
openClip.addEventListener('click', () => {
    if (session) stop();
    showClips();
});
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
    const number = event.isComposing ? null : spokenTotal(phrase.value);
    const invalid = !empty && !event.isComposing && number === null;
    phrase.setAttribute('aria-invalid', String(invalid));
    apply.disabled = number === null;
    apply.textContent = number === null ? 'Set total' : 'Set to ' + number;
    status.textContent = empty ? 'No text yet.' : invalid ? 'Try 1–99.' : '';
    const hint = empty ? dictationHelp : typingGuide;
    if (guide.textContent !== hint) {
        guide.textContent = hint;
        mic.scrollIntoView({ block: 'nearest' });
    }
}
phrase.addEventListener('focus', event => {
    if (!phrase.value) previewCount(event);
});
phrase.addEventListener('input', previewCount);
phrase.addEventListener('compositionend', previewCount);
function confirmTotal(number) {
    if (number === null || document.hidden || dialog.open || clip.open || mode !== 'speech') return;
    if (number === count) clearDraft();
    else applySpeech(number);
    status.textContent = 'Set to ' + number + '.';
    if (undo.hidden) phrase.blur();
    else undo.focus({ preventScroll: true });
    mic.scrollIntoView({ block: 'nearest' });
}
dictate.addEventListener('submit', event => {
    event.preventDefault();
    if (dictate.hidden || apply.disabled) return;
    confirmTotal(spokenTotal(phrase.value));
});
undo.addEventListener('click', () => {
    if (previous !== null) change(previous);
    if (dictate.hidden) listen.focus();
    else phrase.focus();
});
document.addEventListener('keydown', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    if (event.repeat) event.preventDefault();
    else if (event.key === ' ' && event.target === document.body && !dialog.open && !clip.open) {
        event.preventDefault();
        add.click();
    }
});
function leave() {
    permissionCheck = null;
    if (!dictate.hidden && phrase.value) clearDraft();
    if (session) stop('Listening stopped.');
}
document.addEventListener('visibilitychange', () => {
    if (document.hidden) leave();
    else if (mode === 'sounds' && !listen.hidden && !session) checkPermission();
});
window.addEventListener('pagehide', leave);
