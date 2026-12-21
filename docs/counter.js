import { Microphone, unavailable } from './microphone.js';

const byId = id => document.getElementById(id);
const add = byId('add');
const subtract = byId('subtract');
const reset = byId('reset');
const total = byId('total');
const dialog = document.querySelector('dialog');
const methods = document.querySelectorAll('[data-mode]');
const mic = byId('mic');
const listen = byId('listen');
const status = byId('status');
const undo = byId('undo');
const level = byId('level');
const storage = byId('storage');
const key = 'counter.total.v1';
let mode = 'tap';
let session = null;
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

function stop(message = '') {
    session?.stop();
    session = null;
    listen.removeAttribute('data-active');
    listen.textContent = 'Start listening';
    level.hidden = true;
    level.value = 0;
    status.textContent = message;
}

function choose(next) {
    if (mode === next) return;
    stop();
    previous = null;
    undo.hidden = true;
    mode = next;
    for (const button of methods) button.setAttribute('aria-pressed', button.dataset.mode === mode);
    mic.hidden = mode === 'tap';
    if (mode === 'tap') return;
    const reason = unavailable(mode);
    byId('guide').textContent = reason || (mode === 'sounds'
        ? 'Press Start listening to count distinct sounds. Audio stays on your device.'
        : 'Say “twenty one” for 21. The last English number (1–99) sets the total. Your browser may send audio to a speech service.');
    listen.hidden = Boolean(reason);
    mic.scrollIntoView({ block: 'nearest' });
}

function start() {
    if (document.hidden || dialog.open || mode === 'tap' || unavailable(mode)) return;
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
            if (number !== undefined && number !== count) {
                const before = count;
                change(number);
                previous = before;
                undo.hidden = false;
            }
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
undo.addEventListener('click', () => {
    if (previous !== null) change(previous);
    listen.focus();
});
document.addEventListener('keydown', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    if (event.repeat) event.preventDefault();
    else if (event.key === ' ' && event.target === document.body && !dialog.open) {
        event.preventDefault();
        add.click();
    }
});
function leave() {
    if (session) stop('Listening stopped.');
}
document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); });
window.addEventListener('pagehide', leave);
