import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, readFile, realpath } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, firefox } from 'playwright';
import '../tool/standalone.mjs';

const root = await realpath('docs');
const types = { html: 'text/html', svg: 'image/svg+xml', css: 'text/css', js: 'text/javascript' };
const files = new Map();
for (const name of ['index.html', 'icon.svg', 'counter.css', 'counter.js', 'inputs.js', 'microphone.js',
    'english.js', 'recognition.js', 'models.js', 'transcript.js', 'clips.js', 'handsfree.js', 'stream.js', 'pcm.js', 'meter.js']) {
    const path = join(root, name);
    assert.equal(await realpath(path), path, 'Unexpected symlink');
    files.set('/counter/' + name, { body: await readFile(path), type: types[name.split('.').pop()] });
}
const server = createServer((req, res) => {
    const file = files.get(req.url === '/counter/' ? '/counter/index.html' : req.url);
    if (req.method !== 'GET' || !file) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': file.type + '; charset=utf-8' }).end(file.body);
});

const mobile = { width: 390, height: 844 };
async function preview(page, name) {
    if (process.env.COUNTER_PREVIEWS) {
        await mkdir('build/previews', { recursive: true });
        await page.screenshot({ path: 'build/previews/web-' + name + '.png', fullPage: true });
    }
}

async function checkCounter(page, url) {
    await page.goto(url);
    await page.waitForSelector('#add:enabled');
    assert.ok(await page.evaluate(async () => {
        const icon = new Image();
        icon.src = document.querySelector('link[rel=icon]').href;
        await icon.decode();
        return icon.naturalWidth > 0;
    }));
    const add = page.getByRole('button', { name: 'Add one' });
    const total = async n => assert.equal(await page.textContent('#total'), String(n));
    await total(0);
    assert.ok(await page.isDisabled('#subtract'));
    assert.ok(await page.isDisabled('#reset'));
    await preview(page, 'start');
    await add.tap();
    await add.tap();
    await total(2);
    await page.tap('#subtract');
    await total(1);
    await add.focus();
    for (const key of ['Space', 'Enter']) {
        await page.keyboard.down(key);
        await page.keyboard.down(key);
        await page.keyboard.up(key);
    }
    await total(3);
    await page.reload();
    await page.waitForSelector('#add:enabled');
    await total(3);
    await page.click('#reset');
    await page.keyboard.press('Escape');
    await total(3);
    await page.click('#reset');
    await page.click('dialog [value=cancel]');
    await total(3);
    await page.click('#reset');
    await page.click('dialog [value=reset]');
    await page.waitForSelector('#subtract:disabled');
    await total(0);
    await page.evaluate(() => { for (let i = 0; i < 42; i++) document.querySelector('#add').click(); });
    await total(42);
    await preview(page, 'count');
    for (const [width, height] of [[1280, 870], [780, 360], [320, 568]]) {
        await page.setViewportSize({ width, height });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await preview(page, String(width));
    }
    await page.setViewportSize(mobile);
    await page.emulateMedia({ colorScheme: 'dark' });
    await preview(page, 'night');
    await page.emulateMedia({ colorScheme: 'light' });
}

async function checkSteps(page, url) {
    await page.addInitScript(installTestInputs);
    await page.goto(url);
    const total = async n => assert.equal(await page.textContent('#total'), String(n));
    const steps = page.getByRole('group', { name: 'Count by' });
    const ones = steps.getByRole('button', { name: 'Ones', exact: true });
    const tens = steps.getByRole('button', { name: 'Tens', exact: true });
    assert.ok(await steps.isVisible(), 'Offer a visible count step');
    assert.equal(await ones.getAttribute('aria-pressed'), 'true');
    await page.tap('#add');
    await tens.tap();
    await total(1);
    assert.equal(await tens.getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', { name: 'Subtract ten' }).tap();
    await total(0);
    assert.ok(await page.isDisabled('#subtract'));
    await page.getByRole('button', { name: 'Add ten' }).tap();
    await page.locator('#add').blur();
    await page.keyboard.press('Space');
    await total(20);
    await preview(page, 'tens');
    await page.tap('#subtract');
    await total(10);
    await page.tap('[data-mode=sounds]');
    await page.tap('#listen');
    await page.waitForSelector('#level:visible');
    await page.evaluate(() => window.bursts());
    await page.waitForFunction(() => document.querySelector('#total').textContent === '50');
    await ones.tap();
    assert.equal(await page.evaluate(() => window.tracks[0].readyState), 'ended');
    await page.evaluate(() => window.testAudio.close());
    await page.tap('#add');
    await total(51);
    await page.tap('[data-mode=speech]');
    await page.tap('#listen');
    await tens.tap();
    await page.evaluate(() => window.requests[0].send('two'));
    assert.ok(await page.evaluate(() => window.requests[0].aborted));
    await total(51);
    await page.reload();
    await page.waitForSelector('#add:enabled');
    await total(51);
    assert.equal(await ones.getAttribute('aria-pressed'), 'true');
    await page.evaluate(() => localStorage.setItem('counter.total.v1', String(Number.MAX_SAFE_INTEGER - 9)));
    await page.reload();
    await tens.tap();
    assert.ok(await page.isDisabled('#add'));
    await page.tap('#subtract');
    await total(Number.MAX_SAFE_INTEGER - 19);
    assert.ok(await page.isEnabled('#add'));
}

// Use actual browser Web Audio routing and a synthetic input stream, never a real microphone.
function installTestInputs() {
    window.calls = 0;
    window.requests = [];
    window.tracks = [];
    window.fakeGet = 'ready';
    const get = async () => {
        window.calls++;
        if (window.fakeGet === 'deny') throw new DOMException('denied', 'NotAllowedError');
        const audio = new AudioContext();
        const output = audio.createMediaStreamDestination();
        const track = output.stream.getAudioTracks()[0];
        window.tracks.push(track);
        window.testAudio = audio;
        window.bursts = () => {
            const source = audio.createBufferSource();
            const buffer = audio.createBuffer(1, audio.sampleRate * 1.6, audio.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < data.length; i++) {
                const t = i / audio.sampleRate;
                if (t >= .25 && t < 1.45 && (t - .25) % .3 < .12) {
                    data[i] = Math.sin(2 * Math.PI * 440 * t) * .4;
                }
            }
            source.buffer = buffer;
            source.connect(output);
            source.start();
            return new Promise(resolve => { source.onended = resolve; });
        };
        if (window.fakeGet === 'delay') {
            await new Promise(resolve => { window.resolveMic = resolve; });
        }
        return output.stream;
    };
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: get } });
    class Speech {
        start() {
            window.requests.push(this);
            this.onstart();
        }
        send(text, isFinal = true) {
            this.onresult({ results: [{ 0: { transcript: text }, isFinal }] });
        }
        abort() {
            this.aborted = true;
            this.onend();
        }
    }
    Object.defineProperty(window, 'SpeechRecognition', { value: Speech });
}

// Keep CI offline. Only the downloaded Vosk code is simulated. Record and decode in the browser.
function installClipEngine() {
    window.downloads = 0;
    window.reading = 'offline';
    const original = window.fetch;
    window.fetch = async (url, options) => {
        if (!String(url).startsWith('https://cdn.jsdelivr.net/')) return original(url, options);
        window.downloads++;
        if (!options.integrity || options.credentials !== 'omit' || window.reading === 'offline') {
            throw Error('Download blocked');
        }
        return new Response('fixture');
    };
    window.Worker = class {
        constructor() { window.engine = this; }
        postMessage(message) {
            if (message.action === 'create') window.vocabulary = JSON.parse(message.grammar);
            if (message.action === 'load') {
                if (window.loadTestModel) return window.loadTestModel(this, message.modelUrl);
                const event = window.reading === 'missing' ? 'missingModel' : 'load';
                this.onmessage({ data: { event } });
            }
            if (message.action === 'audioChunk') {
                window.hasSamples ||= message.sampleRate === 16000 && message.data.some(v => Math.abs(v) > 1000);
                // Each chunk returns a result at the end of a phrase, or a temporary partial.
                const text = window.segments?.shift();
                if (text) this.reply(text);
                else this.onmessage({ data: { event: 'partialresult', result: { partial: 'six' } } });
            }
            if (message.action === 'retrieveFinalResult' && window.reading !== 'pending') {
                this.reply(window.reading);
            }
        }
        reply(text) { this.onmessage({ data: { event: 'result', result: { text } } }); }
        terminate() { this.stopped = true; }
    };
}

// A single pulse in an otherwise silent mono PCM clip. The browser still decodes the whole file.
function longClip(seconds) {
    const bytes = seconds * 16000 * 2;
    const buffer = Buffer.alloc(44 + bytes);
    buffer.write('RIFF');
    buffer.writeUInt32LE(bytes + 36, 4);
    buffer.write('WAVEfmt ', 8);
    buffer.writeUInt32LE(16, 16);
    buffer.writeUInt16LE(1, 20);
    buffer.writeUInt16LE(1, 22);
    buffer.writeUInt32LE(16000, 24);
    buffer.writeUInt32LE(32000, 28);
    buffer.writeUInt16LE(2, 32);
    buffer.writeUInt16LE(16, 34);
    buffer.write('data', 36);
    buffer.writeUInt32LE(bytes, 40);
    buffer.writeInt16LE(8192, 50);
    return { name: 'count.wav', mimeType: 'audio/wav', buffer };
}

async function checkSlowCounts(page, url) {
    await page.addInitScript(installTestInputs);
    await page.addInitScript(installClipEngine);
    await page.goto(url);
    await page.tap('[data-step="10"]');
    await page.tap('[data-mode=speech]');
    await page.evaluate(() => {
        window.segments = ['ten', null, 'twenty'];
        window.reading = 'thirty';
    });
    await page.setInputFiles('#audioFile', longClip(90));
    await page.waitForFunction(() => Number.isFinite(document.querySelector('#playback').duration));
    assert.ok(await page.isEnabled('#readClip'), 'Accept 90 seconds, including long pauses');
    await page.tap('#readClip');
    await page.waitForSelector('#setClip:visible');
    assert.equal(await page.textContent('#setClip'), 'Set to 30');
    assert.equal(await page.inputValue('#clipPhrase'), 'ten twenty thirty');
    assert.equal(await page.textContent('#total'), '0');
    await page.tap('#closeClip');
    await page.setInputFiles('#audioFile', longClip(91));
    await page.waitForFunction(() => document.querySelector('#clipStatus').textContent.includes('90 seconds'));
    assert.ok(await page.isHidden('#setClip'));
    await page.tap('#closeClip');
    await page.clock.install();
    await page.tap('#recordClip');
    await page.waitForSelector('#record[data-active]');
    await page.clock.fastForward(20000);
    assert.equal(await page.evaluate(() => window.tracks[0].readyState), 'live');
    assert.ok(await page.isVisible('#elapsed'));
    await page.evaluate(() => window.bursts());
    await page.clock.fastForward(71000);
    await page.waitForSelector('#saveAudio:visible');
    assert.ok(await page.isHidden('#elapsed'));
    assert.equal(await page.evaluate(() => window.tracks[0].readyState), 'ended');
    await page.evaluate(() => window.testAudio.close());
    await page.tap('#closeClip');
    assert.equal(await page.textContent('#total'), '0');
}

async function checkTranscripts(page, url) {
    await page.addInitScript(installTestInputs);
    await page.addInitScript(installClipEngine);
    await page.goto(url);
    const total = async n => assert.equal(await page.textContent('#total'), String(n));
    const say = async words => {
        await page.tap('#listen');
        await page.evaluate(text => window.requests.at(-1).send(text), words);
    };
    await page.tap('[data-step="10"]');
    await page.tap('#add');
    await page.tap('[data-mode=speech]');
    await say('ten twenty thirty');
    await total(10);
    assert.ok(await page.isVisible('#livePhrase'), 'Review the whole transcript before setting a total in Tens');
    assert.equal(await page.inputValue('#livePhrase'), 'ten twenty thirty');
    assert.equal(await page.textContent('#lastNumber'), 'Set to 30');
    await page.tap('#lastNumber');
    await total(30);
    await say('forty sixty');
    assert.match(await page.textContent('#issue'), /expected 50 but got 60/);
    assert.equal(await page.textContent('#projected'), 'Use 50');
    await page.fill('#livePhrase', 'forty fifty');
    assert.ok(await page.isHidden('#projected'));
    assert.match(await page.textContent('#liveTranscript'), /forty sixty/);
    await page.tap('#cancelCount');
    await total(30);
    await say('ad 6 no wait 7');
    assert.equal(await page.inputValue('#livePhrase'), 'ad 6 no wait 7');
    assert.ok(await page.isHidden('#lastNumber'));
    await page.fill('#livePhrase', 'add 7');
    assert.match(await page.textContent('#issue'), /30 \+ 7 = 37/);
    await checkInView(page, '#lastNumber');
    await preview(page, 'edit-speech');
    await page.tap('#lastNumber');
    await total(37);
    await page.tap('[data-step="1"]');
    await page.tap('#undo');
    await total(30);
    await page.tap('[data-step="10"]');
    await say('ten add another ten add six');
    assert.match(await page.textContent('#issue'), /10 \+ 10 \+ 6 = 26/);
    await page.tap('[data-step="1"]');
    assert.ok(await page.isHidden('#review'));
    assert.equal(await page.inputValue('#livePhrase'), '');
    await total(30);
    await say('add 6');
    await total(30);
    assert.match(await page.textContent('#issue'), /30 \+ 6 = 36/);
    await page.tap('#lastNumber');
    await total(36);
    await page.tap('#listen');
    await page.evaluate(() => {
        const results = ['ten', 'add another ten', 'add six'].map(transcript => ({ 0: { transcript }, isFinal: true }));
        window.requests.at(-1).onresult({ results });
    });
    await total(36);
    assert.equal(await page.inputValue('#livePhrase'), 'ten add another ten add six');
    await page.tap('#cancelCount');
    await say('one two three');
    await total(3);
    assert.match(await page.textContent('#status'), /one two three/);
    await page.tap('[data-mode=tap]');
    await page.tap('[data-mode=speech]');
    await say('three');
    await page.tap('#subtract');
    assert.doesNotMatch(await page.textContent('#status'), /three/);
    await page.tap('#add');
    await page.tap('#keyboard');
    await page.fill('#phrase', '10... add another 10... add 6');
    assert.match(await page.textContent('#status'), /10 \+ 10 \+ 6 = 26/);
    await total(3);
    await page.tap('#apply');
    await total(26);
    await page.fill('#phrase', 'add 7');
    assert.equal(await page.textContent('#apply'), 'Set to 33');
    await page.focus('#apply');
    await page.keyboard.down('Space');
    await page.evaluate(() => {
        const field = document.querySelector('#phrase');
        field.value = 'add 8';
        field.dispatchEvent(new InputEvent('input'));
    });
    await page.keyboard.up('Space');
    await total(26);
    assert.equal(await page.textContent('#apply'), 'Set to 34');
    await page.tap('[data-step="10"]');
    assert.equal(await page.inputValue('#phrase'), '');
    await page.evaluate(() => { window.reading = 'add six no wait seven'; });
    await page.setViewportSize({ width: 320, height: 480 });
    await page.setInputFiles('#audioFile', longClip(2));
    await page.tap('#readClip');
    await page.waitForSelector('#clipPhrase:visible');
    assert.equal(await page.inputValue('#clipPhrase'), 'add six no wait seven');
    assert.ok(await page.isHidden('#setClip'));
    await page.fill('#clipPhrase', 'add seven');
    assert.ok(await page.isVisible('#playback'));
    assert.match(await page.textContent('#clipTranscript'), /add six no wait seven/);
    assert.match(await page.textContent('#clipStatus'), /26 \+ 7 = 33/);
    await checkInView(page, '#setClip');
    await total(26);
    await preview(page, 'edit-recording');
    await page.fill('#clipPhrase', 'add seven wait');
    assert.ok(await page.isHidden('#setClip'));
    await page.fill('#clipPhrase', 'add seven');
    await page.tap('#setClip');
    assert.equal(await page.inputValue('#clipPhrase'), '');
    assert.equal(await page.getAttribute('#playback', 'src'), null);
    await total(33);
    await page.tap('#undo');
    await total(26);
    await page.evaluate(() => { window.segments = ['ten', 'add another ten']; window.reading = 'add six'; });
    await page.setInputFiles('#audioFile', longClip(4));
    await page.waitForSelector('#setClip:visible');
    assert.equal(await page.inputValue('#clipPhrase'), 'ten add another ten add six');
    assert.match(await page.textContent('#clipStatus'), /10 \+ 10 \+ 6 = 26/);
    await page.keyboard.press('Enter');
    assert.ok(await page.isVisible('#clip'));
    await page.tap('#closeClip');
    await total(26);
}

function prepareTestModel() {
    window.loadTestModel = (engine, url) => {
        const root = '/vosk/' + url.replace(/\W/g, '_');
        const request = indexedDB.open('/vosk', 21);
        request.onupgradeneeded = () => request.result.createObjectStore('FILE_DATA');
        request.onsuccess = () => {
            const db = request.result;
            const tx = db.transaction('FILE_DATA', 'readwrite');
            const store = tx.objectStore('FILE_DATA');
            for (const name of ['', '/am/final.mdl', '/graph/Gr.fst', '/graph/HCLr.fst', '/extracted.ok']) {
                store.put({}, root + name);
            }
            store.put({}, '/vosk/another-model/extracted.ok');
            store.put({}, root + '.other');
            tx.oncomplete = () => {
                db.close();
                engine.onmessage({ data: { event: 'load', result: true } });
            };
        };
    };
}

async function checkHandsFree(page, url) {
    await page.addInitScript(installTestInputs);
    await page.addInitScript(installClipEngine);
    await page.goto(url);
    await page.tap('[data-step="10"]');
    await page.tap('#add');
    await page.tap('#add');
    await page.tap('[data-mode="speech"]');
    const button = page.getByRole('button', { name: 'Hands-free', exact: true });
    assert.ok(await button.isVisible(), 'Offer local streaming from Speech');
    await button.tap();
    await page.waitForSelector('#downloadStream:visible');
    assert.equal(await page.evaluate(() => window.calls + window.downloads), 0);
    assert.match(await page.textContent('#streamInfo'), /44 MB/);
    await page.evaluate(prepareTestModel);
    await page.evaluate(() => { window.reading = 'pending'; });
    await page.tap('#downloadStream');
    await page.waitForSelector('#startStream:enabled:visible');
    assert.equal(await page.evaluate(() => window.calls + window.requests.length), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem('counter.english.v1')), 'ready');
    await page.evaluate(() => {
        delete window.loadTestModel;
        window.segments = ['add ten', 'add', 'another ten'];
        window.reading = 'add six';
    });
    await page.tap('#startStream');
    await page.waitForSelector('#stopStream:enabled:visible');
    const initialStop = await page.locator('#stopStream').boundingBox();
    await page.evaluate(() => { window.bursts(); });
    await page.waitForFunction(() => document.querySelector('#streamTotal').value === '40');
    assert.equal(await page.textContent('#total'), '20');
    assert.ok(Math.abs((await page.locator('#stopStream').boundingBox()).y - initialStop.y) < 1,
        'A new phrase must not move Stop');
    await checkInView(page, '#stopStream');
    await preview(page, 'hands-free');
    await page.tap('#stopStream');
    await page.waitForSelector('#streamPhrase:visible');
    assert.equal(await page.inputValue('#streamPhrase'), 'add ten add another ten add six');
    assert.equal(await page.textContent('#setStream'), 'Set to 46');
    assert.equal(await page.textContent('#total'), '20');
    assert.ok(await page.evaluate(() => window.tracks.every(t => t.readyState === 'ended') &&
        window.engine.stopped && !window.requests.length));
    // A late dictation edit during a held press needs a fresh confirmation.
    await page.waitForSelector('#setStream:enabled');
    await page.focus('#setStream');
    await page.keyboard.down('Space');
    await page.evaluate(() => {
        const field = document.querySelector('#streamPhrase');
        field.value = 'add seven';
        field.dispatchEvent(new InputEvent('input'));
    });
    await page.keyboard.up('Space');
    assert.equal(await page.textContent('#total'), '20');
    assert.equal(await page.textContent('#setStream'), 'Set to 27');
    await page.dispatchEvent('#streamPhrase', 'compositionstart');
    assert.ok(await page.isHidden('#setStream'));
    await page.dispatchEvent('#streamPhrase', 'compositionend');
    assert.ok(await page.isVisible('#setStream'));
    await page.fill('#streamPhrase', 'add ten add another ten add six no wait seven');
    assert.ok(await page.isHidden('#setStream'));
    await page.fill('#streamPhrase', 'add ten add another ten add seven');
    assert.equal(await page.textContent('#setStream'), 'Set to 47');
    await preview(page, 'hands-review');
    await page.tap('#setStream');
    assert.equal(await page.textContent('#total'), '47');
    await page.tap('#undo');
    assert.equal(await page.textContent('#total'), '20');

    // A key held down on Stop must never activate the replacement action.
    await page.tap('[data-step="1"]');
    await page.tap('#listen');
    await page.focus('#listen');
    await page.keyboard.down('Space');
    await page.evaluate(() => window.requests.at(-1).send('eight'));
    await page.keyboard.up('Space');
    assert.equal(await page.evaluate(() => window.requests.length), 1);
    assert.equal(await page.textContent('#total'), '8');
    await page.tap('#undo');
    await page.tap('[data-step="10"]');

    // Cancel a pending request, then grant it while a new session is open.
    await page.evaluate(() => { window.fakeGet = 'delay'; });
    await button.tap();
    await page.tap('#startStream');
    await page.waitForFunction(() => window.resolveMic);
    await page.tap('#cancelStream');
    await button.tap();
    await page.evaluate(() => {
        window.resolveMic();
        window.fakeGet = 'ready';
        window.segments = ['ten', 'twenty', 'forty'];
        window.reading = '';
    });
    await page.waitForFunction(() => window.tracks.at(-1).readyState === 'ended');
    await page.setViewportSize({ width: 568, height: 320 });
    await page.tap('#startStream');
    await page.waitForSelector('#stopStream:enabled:visible');
    await page.evaluate(() => { window.bursts(); });
    await page.waitForFunction(() => document.querySelector('#streamHeard').textContent.includes('forty'));
    await checkInView(page, '#stopStream');
    await checkInView(page, '#cancelStream');
    // A second Stop tap can land on another action on a short screen.
    const stop = await page.locator('#stopStream').boundingBox();
    const tapStop = () => page.touchscreen.tap(stop.x + stop.width / 2, stop.y + stop.height / 2);
    await tapStop();
    await page.waitForSelector('#alternativeStream:visible');
    // The second press can also be held through the transition.
    await page.mouse.move(stop.x + stop.width / 2, stop.y + stop.height / 2);
    await page.mouse.down();
    await page.waitForSelector('#alternativeStream:enabled');
    await page.mouse.up();
    assert.equal(await page.textContent('#total'), '20');
    assert.ok(await page.isVisible('#streamDialog'));
    assert.equal(await page.textContent('#alternativeStream'), 'Use 30');
    await checkLargeTextReview(page);
    assert.equal(await page.textContent('#alternativeStream'), 'Use 30');
    await page.tap('#alternativeStream');
    assert.equal(await page.textContent('#total'), '30');
    await page.tap('#undo');
    assert.equal(await page.textContent('#total'), '20');
    await button.tap();
    await page.tap('#startStream');
    await page.waitForSelector('#stopStream:enabled:visible');
    const attempts = await page.evaluate(() => window.calls);
    // An interruption can end listening just as the user reaches for Stop.
    await page.evaluate(() => window.tracks.at(-1).dispatchEvent(new Event('mute')));
    await page.waitForSelector('#streamPhrase:visible');
    await tapStop();
    await page.waitForSelector('#cancelStream:enabled:visible');
    assert.equal(await page.evaluate(() => window.calls), attempts);
    assert.ok(await page.isHidden('#startStream'));
    assert.equal(await page.inputValue('#streamPhrase'), '');
    await page.tap('#cancelStream');
    assert.ok(await page.locator('#listen').evaluate(el => el.scrollWidth <= el.clientWidth),
        'Quick phrase must fit inside its button');
}

async function checkLargeTextReview(page) {
    // Enlarged six-digit choices must leave room to scroll and edit the transcript.
    await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
    const transcript = page.locator('#streamPhrase');
    const original = await transcript.inputValue();
    await transcript.fill('999970 999980 999999');
    assert.equal(await page.textContent('#alternativeStream'), 'Use 999990');
    for (const [width, height] of [[568, 320], [320, 568]]) {
        await page.setViewportSize({ width, height });
        for (const control of ['#cancelStream', '#setStream', '#alternativeStream']) {
            await checkInView(page, control);
        }
        assert.ok((await page.locator('#streamBody').boundingBox()).height >= 64);
    }
    // An on-screen keyboard can leave less height than the choices alone.
    for (const height of [200, 280]) {
        await page.setViewportSize({ width: 320, height });
        await transcript.evaluate(field => field.scrollIntoView({ block: 'center' }));
        await transcript.press('Control+End');
        await transcript.press('Backspace');
        await page.keyboard.type('9');
        assert.equal(await transcript.inputValue(), '999970 999980 999999');
        assert.ok(await transcript.evaluate(field => {
            const box = field.getBoundingClientRect();
            return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === field;
        }), 'Keep the editor visible while correcting a count');
    }
    await page.setViewportSize({ width: 568, height: 320 });
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
    await transcript.fill(original);
}

// No service fallback. Discard in-flight work on cancellation, mute or focus loss.
async function checkHandsFreeInterrupted(page, url) {
    await page.addInitScript(installTestInputs);
    await page.addInitScript(installClipEngine);
    await page.goto(url);
    await page.tap('[data-mode=speech]');
    await page.tap('#handsFree');
    await page.evaluate(() => {
        window.reading = 'pending';
        window.loadTestModel = worker => { window.late = worker; };
    });
    await page.tap('#downloadStream');
    await page.waitForFunction(() => window.late);
    await page.tap('#cancelStream');
    await page.evaluate(() => window.late.onmessage({ data: { event: 'load' } }));
    assert.ok(await page.evaluate(() => window.late.stopped && !window.calls));
    await page.evaluate(prepareTestModel);
    await page.tap('#handsFree');
    await page.tap('#downloadStream');
    await page.waitForSelector('#startStream:visible');
    await page.evaluate(() => {
        delete window.loadTestModel;
        window.loadTestModel = worker => { window.beforeMic = worker; };
    });
    await page.tap('#startStream');
    await page.waitForFunction(() => window.beforeMic);
    await page.evaluate(() => {
        Object.defineProperty(document, 'hasFocus', { value: () => false, configurable: true });
        window.dispatchEvent(new Event('blur'));
        window.beforeMic.onmessage({ data: { event: 'load' } });
    });
    await page.waitForSelector('#startStream:visible');
    assert.equal(await page.evaluate(() => window.calls), 0, 'Do not open a mic on an unfocused page');
    await page.evaluate(() => {
        delete document.hasFocus;
        delete window.loadTestModel;
        window.fakeGet = 'deny';
        window.locks = [];
        Object.defineProperty(navigator, 'wakeLock', { value: {
            request: async () => {
                const lock = { released: false, async release() { this.released = true; } };
                window.locks.push(lock);
                return lock;
            },
        } });
    });
    await page.tap('#startStream');
    await page.waitForFunction(() => document.querySelector('#streamStatus').textContent.includes('blocked'));
    await page.evaluate(() => { window.fakeGet = 'ready'; });
    for (const cause of ['mute', 'blur', 'hidden', 'limit']) {
        await page.evaluate(() => { window.segments = ['add ten']; window.reading = 'add six'; });
        await page.tap('#startStream');
        await page.waitForSelector('#stopStream:enabled:visible');
        await page.evaluate(() => { window.bursts(); });
        await page.waitForFunction(() => document.querySelector('#streamTotal').value === '10');
        await page.evaluate(cause => {
            if (cause === 'mute') window.tracks.at(-1).dispatchEvent(new Event('mute'));
            if (cause === 'blur') window.dispatchEvent(new Event('blur'));
            if (cause === 'hidden') {
                Object.defineProperty(document, 'hidden', { value: true, configurable: true });
                document.dispatchEvent(new Event('visibilitychange'));
                delete document.hidden;
                document.dispatchEvent(new Event('visibilitychange'));
            }
            if (cause === 'limit') {
                const now = performance.now();
                performance.now = () => now + 900000;
            }
        }, cause);
        await page.waitForSelector('#streamPhrase:visible');
        assert.equal(await page.inputValue('#streamPhrase'), cause === 'limit' ? 'add ten add six' : 'add ten');
        if (cause !== 'limit') assert.match(await page.textContent('#streamStatus'), /missing/);
        assert.equal(await page.textContent('#total'), '0');
        assert.ok(await page.evaluate(() => window.locks.length && window.locks.every(l => l.released) &&
            window.tracks.every(t => t.readyState === 'ended') && !window.requests.length));
        await page.evaluate(() => window.testAudio.close());
        await page.keyboard.press('Escape');
        if (cause !== 'limit') await page.tap('#handsFree');
    }
    await page.tap('#add');
    assert.equal(await page.textContent('#total'), '1');
}

async function checkModelSettings(page, url) {
    await page.addInitScript(installTestInputs);
    await page.addInitScript(installClipEngine);
    await page.goto(url);
    await page.tap('#add');
    await page.tap('[data-mode=speech]');
    const settings = page.getByRole('button', { name: 'Speech settings', exact: true });
    const action = page.locator('#modelAction');
    const waitForAction = async label => page.waitForFunction(label => {
        const el = document.querySelector('#modelAction');
        return el.offsetWidth && !el.disabled && el.textContent === label;
    }, label);
    await settings.tap();
    await waitForAction('Download model');
    assert.match(await page.textContent('#modelStatus'), /Not downloaded/);
    assert.match(await page.textContent('#modelLocation'), /IndexedDB/);
    assert.match(await page.textContent('#modelInfo'), /44 MB/);
    assert.equal(await page.evaluate(() => window.downloads), 0);
    await action.tap();
    await waitForAction('Download model');
    assert.match(await page.textContent('#modelStatus'), /could not|failed/i);
    await page.evaluate(() => {
        window.reading = 'pending';
        window.loadTestModel = engine => { window.late = engine; };
    });
    await action.tap();
    await page.waitForFunction(() => window.late);
    await action.tap();
    await waitForAction('Download model');
    await page.evaluate(() => window.late.onmessage({ data: { event: 'load' } }));
    assert.ok(await page.evaluate(() => window.late.stopped));
    assert.equal(await page.evaluate(() => localStorage.getItem('counter.english.v1')), null);

    // Use real browser storage with the pinned worker's directory convention.
    await page.evaluate(prepareTestModel);
    await action.tap();
    await waitForAction('Remove model');
    assert.match(await page.textContent('#modelStatus'), /Downloaded/);
    assert.equal(await page.evaluate(() => localStorage.getItem('counter.english.v1')), 'ready');
    assert.equal(await page.evaluate(() => window.calls), 0);
    // A full localStorage can reject the preference while IndexedDB still holds the model.
    await page.evaluate(() => {
        localStorage.removeItem('counter.english.v1');
        const save = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) {
            if (key === 'counter.english.v1') throw new DOMException('Full', 'QuotaExceededError');
            save.call(this, key, value);
        };
    });
    await page.tap('#closeSettings');
    await page.tap('#settings');
    await waitForAction('Remove model');
    await page.tap('#closeSettings');
    await page.setInputFiles('#audioFile', { name: 'sample.wav', mimeType: 'audio/wav', buffer: Buffer.from('test') });
    await page.waitForSelector('#clipPreview:visible');
    assert.ok(await page.isHidden('#downloadInfo'));
    await page.tap('#closeClip');
    await page.reload();
    await page.tap('[data-mode=speech]');
    await settings.tap();
    await waitForAction('Remove model');
    await action.tap();
    await page.tap('#keepModel');
    await waitForAction('Remove model');
    assert.equal(await page.evaluate(() => localStorage.getItem('counter.english.v1')), 'ready');
    const other = await page.context().newPage();
    other.setDefaultTimeout(7000);
    await other.addInitScript(installClipEngine);
    await other.goto(url);
    await other.tap('[data-mode=speech]');
    await action.tap();
    // Close in the same task, before the IndexedDB transaction can finish.
    await page.evaluate(() => {
        document.querySelector('#confirmRemove').click();
        document.querySelector('#closeSettings').click();
    });
    assert.equal(await page.evaluate(() => localStorage.getItem('counter.english.v1')), null);
    await settings.tap();
    await waitForAction('Download model');
    await other.setInputFiles('#audioFile', { name: 'sample.wav', mimeType: 'audio/wav', buffer: Buffer.from('test') });
    await other.waitForSelector('#downloadInfo:visible');
    assert.equal(await other.textContent('#readClip'), 'Download and read');
    assert.equal(await other.evaluate(() => window.downloads), 0);
    await other.close();
    const remaining = await page.evaluate(() => new Promise((resolve, reject) => {
        const open = indexedDB.open('/vosk');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
            const db = open.result;
            const keys = db.transaction('FILE_DATA').objectStore('FILE_DATA').getAllKeys();
            keys.onsuccess = () => { db.close(); resolve(keys.result); };
        };
    }));
    assert.equal(remaining.length, 2);
    assert.ok(remaining.includes('/vosk/another-model/extracted.ok'));
    assert.ok(remaining.some(key => key.endsWith('.other')));
    await page.keyboard.press('Escape');
    assert.ok(await page.isHidden('#settingsDialog'));
    assert.equal(await page.evaluate(() => window.downloads), 0);
    assert.equal(await page.evaluate(() => window.calls), 0);
    assert.equal(await page.textContent('#total'), '1');
    await page.tap('#listen');
    await settings.tap();
    await page.evaluate(() => window.requests[0].send('eight'));
    assert.ok(await page.evaluate(() => window.requests[0].aborted));
    await waitForAction('Download model');
    await page.tap('#closeSettings');
    assert.equal(await page.textContent('#total'), '1');
    await page.evaluate(() => {
        Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Blocked', 'SecurityError'); } });
    });
    await settings.tap();
    await waitForAction('Check again');
    assert.match(await page.textContent('#modelStatus'), /storage/);
    await page.tap('#closeSettings');
    await page.tap('#add');
    assert.equal(await page.textContent('#total'), '2');
}

async function checkRecording(page, url) {
    await page.addInitScript(installTestInputs);
    await page.addInitScript(installClipEngine);
    await page.goto(url);
    await page.tap('#add');
    assert.ok(await page.isHidden('#clipTools'));
    await page.tap('[data-mode=speech]');
    const record = page.getByRole('button', { name: 'Record', exact: true });
    assert.ok(await record.isVisible(), 'Start a recording directly from Speech');
    assert.equal(await page.evaluate(() => window.calls), 0);
    await page.tap('#listen');
    await page.evaluate(() => { window.fakeGet = 'deny'; });
    await record.tap();
    await page.evaluate(() => window.requests[0].send('nine'));
    assert.ok(await page.evaluate(() => window.requests[0].aborted));
    assert.equal(await page.evaluate(() => window.calls), 1);
    assert.match(await page.textContent('#clipStatus'), /blocked/);
    assert.ok(await page.isEnabled('#openAudio'));

    await page.evaluate(() => { window.fakeGet = 'ready'; });
    await page.tap('#record');
    await page.waitForSelector('#record[data-active]');
    assert.ok(await page.isDisabled('#openAudio'));
    await page.evaluate(() => window.bursts());
    await page.tap('#record');
    await page.waitForSelector('#saveAudio:visible');
    assert.equal(await page.evaluate(() => window.tracks[0].readyState), 'ended');
    assert.equal(await page.textContent('#total'), '1');
    await page.evaluate(() => window.testAudio.close());
    const downloading = page.waitForEvent('download');
    await page.tap('#saveAudio');
    const saved = await downloading;
    const buffer = await readFile(await saved.path());
    assert.ok(buffer.length > 1000);
    assert.equal(await page.evaluate(() => window.downloads), 0);
    await page.tap('#readClip');
    await page.waitForFunction(() => document.querySelector('#clipStatus').textContent.includes('connection'));
    assert.ok(await page.isVisible('#saveAudio'));
    assert.ok(await page.isHidden('#setClip'));
    assert.ok(await page.isVisible('#typeClip'), 'Let me correct the recording even if the model cannot load');
    await page.tap('#typeClip');
    assert.equal(await page.getAttribute('#clipPhrase', 'aria-invalid'), 'false');
    await page.fill('#clipPhrase', 'add six');
    assert.equal(await page.textContent('#setClip'), 'Set to 7');
    assert.ok(await page.isVisible('#saveAudio'));
    await page.tap('#setClip');
    assert.equal(await page.textContent('#total'), '7');
    await page.tap('#undo');
    assert.equal(await page.textContent('#total'), '1');
    await page.setInputFiles('#audioFile', longClip(2));
    const downloads = await page.evaluate(() => window.downloads);
    await page.tap('#typeClip');
    await page.evaluate(() => document.querySelector('#playback').play());
    await page.waitForFunction(() => document.querySelector('#playback').currentTime > .05);
    await page.fill('#clipPhrase', '21');
    assert.equal(await page.textContent('#setClip'), 'Set to 21');
    assert.equal(await page.evaluate(() => window.downloads), downloads);
    assert.ok(await page.isHidden('#downloadInfo'));
    await preview(page, 'manual-clip');
    await page.keyboard.press('Escape');
    assert.equal(await page.getAttribute('#playback', 'src'), null);
    assert.equal(await page.inputValue('#clipPhrase'), '');
    assert.equal(await page.textContent('#total'), '1');

    const chooser = page.waitForEvent('filechooser');
    await page.tap('#chooseClip');
    const clip = { name: saved.suggestedFilename(), mimeType: 'audio/' +
        saved.suggestedFilename().split('.').pop(), buffer };
    await (await chooser).setFiles(clip);
    assert.ok(await page.isHidden('#saveAudio'));
    assert.match(await page.textContent('#downloadInfo'), /44 MB/);
    await page.evaluate(() => { window.reading = 'pending'; });
    await page.tap('#readClip');
    await page.waitForFunction(() => window.hasSamples);
    const words = await page.evaluate(() => window.vocabulary);
    for (const word of ['one', 'twenty', 'hundred', 'thousand', 'minus', 'reset', '[unk]']) {
        assert.ok(words.includes(word), word);
    }
    await page.tap('#readClip');
    assert.ok(await page.evaluate(() => window.engine.stopped));
    await page.evaluate(() => { window.engine.reply('eight'); window.reading = '[unk] five'; });
    assert.ok(await page.isHidden('#setClip'));
    await page.tap('#readClip');
    await page.waitForFunction(() => document.querySelector('#clipStatus').textContent.includes('No clear count'));
    assert.ok(await page.isHidden('#setClip'));
    await page.evaluate(() => { window.reading = 'twenty one'; });
    await page.tap('#readClip');
    await page.waitForSelector('#setClip:visible');
    assert.equal(await page.textContent('#setClip'), 'Set to 21');
    assert.equal(await page.textContent('#total'), '1');
    assert.equal(await page.evaluate(() => window.calls), 2);
    await preview(page, 'recorded-count');
    await page.tap('#setClip');
    assert.ok(await page.isHidden('#clip'));
    assert.equal(await page.textContent('#total'), '21');
    await page.tap('#undo');
    assert.equal(await page.textContent('#total'), '1');
    // A successful first download enables future previews, never automatic tally changes.
    await page.reload();
    await page.tap('[data-mode=speech]');
    assert.equal(await page.evaluate(() => window.downloads), 0);
    await page.evaluate(() => { window.reading = 'one two three four'; });
    await page.setInputFiles('#audioFile', clip);
    await page.waitForSelector('#setClip:visible');
    assert.equal(await page.textContent('#setClip'), 'Set to 4');
    assert.equal(await page.textContent('#total'), '1');
    assert.equal(await page.evaluate(() => window.calls), 0);
    await page.tap('#closeClip');
    assert.equal(await page.textContent('#total'), '1');
    await page.evaluate(() => { window.reading = 'twenty eight twenty nine twenty twenty one'; });
    await page.setInputFiles('#audioFile', clip);
    await page.waitForSelector('#alternativeClip:visible');
    assert.match(await page.textContent('#clipStatus'), /After 29, expected 30 but got 20/);
    assert.equal(await page.textContent('#setClip'), 'Use 21');
    assert.equal(await page.textContent('#alternativeClip'), 'Use 31');
    await page.keyboard.press('Enter');
    assert.equal(await page.textContent('#total'), '1');
    await page.tap('#alternativeClip');
    assert.equal(await page.textContent('#total'), '31');
    await page.evaluate(() => { window.reading = 'twenty twenty one'; });
    await page.setInputFiles('#audioFile', clip);
    await page.waitForSelector('#alternativeClip:visible');
    assert.match(await page.textContent('#clipStatus'), /After 31, expected 32 but got 20/);
    assert.equal(await page.textContent('#alternativeClip'), 'Use 33');
    await page.tap('#closeClip');
    assert.equal(await page.textContent('#total'), '31');
    await page.tap('#undo');
    assert.equal(await page.textContent('#total'), '1');
    await page.evaluate(() => { window.reading = 'missing'; });
    await page.setInputFiles('#audioFile', clip);
    await page.waitForFunction(() => document.querySelector('#clipStatus').textContent.includes('missing'));
    assert.ok(await page.isVisible('#downloadInfo'));
    assert.equal(await page.textContent('#readClip'), 'Download and read');
    assert.ok(await page.isHidden('#setClip'));
    assert.equal(await page.textContent('#total'), '1');
}

async function checkRecordingInterrupted(page, url) {
    await page.addInitScript(installTestInputs);
    await page.goto(url);
    await page.tap('[data-mode=speech]');
    await page.evaluate(() => { window.fakeGet = 'delay'; });
    await page.tap('#recordClip');
    await page.waitForFunction(() => window.resolveMic);
    await page.tap('#closeClip');
    await page.evaluate(() => window.resolveMic());
    await page.waitForFunction(() => window.tracks[0].readyState === 'ended');
    await page.evaluate(() => { window.testAudio.close(); window.fakeGet = 'ready'; });
    await page.tap('#recordClip');
    await page.waitForSelector('#record[data-active]');
    assert.ok(await page.isVisible('#record:focus'));
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    assert.equal(await page.evaluate(() => window.tracks.at(-1).readyState), 'ended');
    await page.evaluate(() => window.testAudio.close());
    assert.ok(await page.isHidden('#saveAudio'));
    await page.setInputFiles('#audioFile', { name: 'empty.wav', mimeType: 'audio/wav', buffer: Buffer.alloc(0) });
    assert.match(await page.textContent('#clipStatus'), /nonempty/);
    assert.ok(await page.isHidden('#readClip'));
    await page.tap('#closeClip');
    await page.tap('[data-mode=sounds]');
    assert.ok(await page.isHidden('#clipTools'));
    assert.equal(await page.textContent('#total'), '0');
}

async function checkListening(page, url) {
    await page.addInitScript(installTestInputs);
    await page.goto(url);
    const mode = name => page.click('[data-mode=' + name + ']');
    const listen = () => page.click('#listen');
    const total = async n => assert.equal(await page.textContent('#total'), String(n));
    await mode('sounds');
    assert.equal(await page.evaluate(() => window.calls), 0);
    await listen();
    await page.waitForSelector('#level:visible');
    await preview(page, 'listening');
    await page.evaluate(() => window.bursts());
    await page.waitForFunction(() => document.querySelector('#total').textContent === '4');
    await total(4);
    await listen();
    assert.equal(await page.evaluate(() => window.tracks[0].readyState), 'ended');
    await page.evaluate(() => { window.testAudio.close(); window.fakeGet = 'delay'; });
    await listen();
    await page.waitForFunction(() => window.resolveMic);
    await mode('speech');
    await page.evaluate(() => window.resolveMic());
    await page.waitForFunction(() => window.tracks.at(-1).readyState === 'ended');
    await page.evaluate(() => window.testAudio.close());
    await preview(page, 'speech');
    assert.equal(await page.evaluate(() => window.requests.length), 0);
    assert.match(await page.textContent('#guide'), /may send audio/);
    assert.match(await page.textContent('#guide'), /twenty one.*21/);
    await page.click('#add');
    await listen();
    await page.evaluate(() => window.requests[0].send('nine', false));
    await total(5);
    await page.evaluate(() => window.requests[0].send('one two three four'));
    await total(4);
    await page.click('#undo');
    await total(5);
    await listen();
    await page.click('#add');
    await page.evaluate(() => window.requests[1].send('eight'));
    await total(6);
    await listen();
    await page.evaluate(() => window.requests[2].send('twenty one'));
    await total(21);
    await listen();
    await page.evaluate(() => window.requests[3].send('hello'));
    await total(21);
    await listen();
    await page.click('#reset');
    await page.evaluate(() => window.requests[4].send('nine'));
    await page.click('dialog [value=cancel]');
    await total(21);
    await listen();
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await page.evaluate(() => window.requests.at(-1).send('one'));
    assert.ok(await page.evaluate(() => window.requests.every(r => r.aborted)));
    await total(21);
    await mode('sounds');
    await page.evaluate(() => { window.fakeGet = 'deny'; });
    await listen();
    await page.waitForFunction(() => document.querySelector('#listen').textContent === 'Start listening');
    assert.match(await page.textContent('#status'), /site.*browser|browser.*site/i);
    await total(21);
    await page.evaluate(() => { window.fakeGet = 'ready'; });
    await listen();
    await page.waitForSelector('#level:visible');
    await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { value: true });
        document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.equal(await page.evaluate(() => window.tracks.at(-1).readyState), 'ended');
    await page.evaluate(() => window.testAudio.close());
}

async function checkPermission(page, url) {
    await page.addInitScript(installTestInputs);
    await page.addInitScript(() => {
        // Some browsers wait for microphone access before resuming Web Audio.
        AudioContext.prototype.resume = () => new Promise((resolve, reject) => {
            window.failResume = () => reject(new DOMException('Audio blocked', 'NotAllowedError'));
        });
    });
    await page.goto(url);
    await page.tap('[data-mode=sounds]');
    assert.equal(await page.evaluate(() => window.calls), 0);
    await page.tap('#listen');
    assert.equal(await page.evaluate(() => window.calls), 1,
        'Start must request the microphone even while audio startup is stalled');
    assert.match(await page.textContent('#status'), /Starting audio/);
    await page.evaluate(() => window.failResume());
    await page.waitForFunction(() => window.tracks[0].readyState === 'ended');
    assert.match(await page.textContent('#status'), /audio/i);
    assert.equal(await page.textContent('#listen'), 'Start listening');
    await page.evaluate(() => { window.testAudio.close(); window.fakeGet = 'delay'; });
    await page.tap('#listen');
    await page.waitForFunction(() => window.resolveMic);
    assert.match(await page.textContent('#status'), /microphone/i);
    await page.tap('#listen');
    await page.evaluate(() => { window.resolveMic(); window.failResume(); });
    await page.waitForFunction(() => window.tracks[1].readyState === 'ended');
    await page.evaluate(() => window.testAudio.close());
    assert.equal(await page.textContent('#status'), '');
    await page.tap('#add');
    assert.equal(await page.textContent('#total'), '1');
}

async function checkBlockedMic(page, url) {
    await page.addInitScript(installTestInputs);
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (Android 16; Mobile) Firefox/150.0' });
        window.permission = 'denied';
        Object.defineProperty(navigator, 'permissions', { value: {
            async query({ name }) {
                if (name !== 'microphone' || window.permission === 'unsupported') throw new TypeError();
                if (window.permission === 'pending') {
                    await new Promise(resolve => { window.reply = resolve; });
                    return { state: 'denied' };
                }
                return { state: window.permission };
            },
        } });
    });
    await page.goto(url);
    const sounds = () => page.tap('[data-mode=sounds]');
    const tap = () => page.tap('[data-mode=tap]');
    const help = /Android.*Apps.*Firefox.*Permissions.*Microphone.*site/i;
    await sounds();
    assert.match(await page.textContent('#status'), help);
    assert.equal(await page.evaluate(() => window.calls), 0);
    await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { value: true, writable: true });
        document.dispatchEvent(new Event('visibilitychange'));
        window.permission = 'prompt';
        document.hidden = false;
        document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.equal(await page.textContent('#status'), '');
    assert.equal(await page.evaluate(() => window.calls), 0);
    await tap();
    await page.evaluate(() => { window.permission = 'unsupported'; window.fakeGet = 'deny'; });
    await sounds();
    assert.equal(await page.textContent('#status'), '');
    await page.tap('#listen');
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('blocked'));
    assert.match(await page.textContent('#status'), help);
    await tap();
    await page.evaluate(() => { window.permission = 'pending'; window.fakeGet = 'ready'; });
    await sounds();
    await page.tap('#listen');
    await page.waitForSelector('#level:visible');
    await page.evaluate(() => window.reply());
    assert.match(await page.textContent('#status'), /Listening/);
    assert.equal(await page.evaluate(() => window.calls), 2);
    await page.tap('#listen');
    await page.evaluate(() => window.testAudio.close());
    assert.equal(await page.textContent('#status'), '');
}

async function checkInView(page, selector) {
    const box = await page.locator(selector).boundingBox();
    assert.ok(box && box.y >= -1 && box.y + box.height <= page.viewportSize().height + 1,
        selector + ' is outside the viewport ' + JSON.stringify(box));
}

async function checkSmallScreens(page, url) {
    await page.addInitScript(installTestInputs);
    const inView = selector => checkInView(page, selector);
    for (const [width, height] of [[360, 640], [320, 568], [568, 320], [780, 360], [390, 844]]) {
        await page.setViewportSize({ width, height });
        await page.goto(url);
        await page.click('[data-mode=speech]');
        await inView('#listen');
        await inView('#recordClip');
        await inView('#chooseClip');
        await inView('#settings');
        await page.click('#listen');
        await inView('#listen');
        await page.evaluate(() => window.requests[0].send('four'));
        await inView('#undo');
        await inView('#listen');
        await page.click('#undo');
        await page.click('#keyboard');
        await inView('#phrase');
        assert.match(await page.textContent('#guide'), /keyboard.*mic.*voice typing/i);
        assert.doesNotMatch(await page.textContent('#guide'), /Gboard/);
        await page.fill('#phrase', '999999');
        const settings = await page.locator('#settings').boundingBox();
        const field = await page.locator('#phrase').boundingBox();
        assert.ok(settings.x + settings.width <= field.x || settings.y + settings.height <= field.y,
            'Speech settings must not overlap the number field');
        await inView('#apply');
        assert.ok(field.width >= 100, 'Leave room for all six digits');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        assert.ok(await page.locator('#apply').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
        await page.fill('#phrase', 't');
        await inView('#phrase');
        await inView('#apply');
        await page.fill('#phrase', 'twenty one');
        await inView('#apply');
        await page.click('#apply');
        await inView('#undo');
        await page.tap('#phrase');
        await inView('#phrase');
        await inView('#undo');
        await page.click('#undo');
        await page.click('[data-mode=sounds]');
        await page.evaluate(() => { window.fakeGet = 'delay'; });
        await page.click('#listen');
        await inView('#listen');
        await page.waitForFunction(() => window.resolveMic);
        await page.click('#listen');
        await page.evaluate(() => window.resolveMic());
        await page.waitForFunction(() => window.tracks.at(-1).readyState === 'ended');
        await page.evaluate(() => window.testAudio.close());
        await page.evaluate(() => { window.fakeGet = 'deny'; });
        await page.click('#listen');
        await page.waitForFunction(() => document.querySelector('#status').textContent.includes('blocked'));
        await inView('#status');
        await inView('#listen');
    }

    // Larger text can force the speech controls past the viewport even when
    // the review dialog itself still fits. Allow vertical scrolling.
    for (const [width, height, px] of [[660, 320, 24], [568, 320, 24], [390, 844, 24], [320, 568, 24], [320, 568, 32]]) {
        await page.setViewportSize({ width, height });
        await page.goto(url);
        await page.evaluate(size => { document.documentElement.style.fontSize = size + 'px'; }, px);
        await page.tap('[data-mode=speech]');
        const fits = async () => assert.ok(await page.evaluate(() =>
            document.documentElement.scrollWidth <= innerWidth + 1 &&
            [...document.querySelectorAll('#streamDialog[open], #listen, #apply, #clipTools, #phrase')].every(el =>
                el.scrollWidth <= el.clientWidth + 1)), 'Speech at ' + px + 'px on ' + width);
        await fits();
        await page.tap('#handsFree');
        await page.waitForSelector('#downloadStream:visible');
        await fits();
        await page.tap('#cancelStream');
        await page.tap('#keyboard');
        await page.fill('#phrase', '999999');
        await fits();
        assert.ok((await page.locator('#phrase').boundingBox()).width >= 5.5 * px, 'Leave room for six digits and padding');
    }
}

async function checkDictation(page, url) {
    await page.addInitScript(() => {
        Object.defineProperty(window, 'SpeechRecognition', { value: undefined });
        Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined });
        Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (Android 16; Mobile) Firefox/150.0' });
        window.calls = 0;
        Object.defineProperty(navigator, 'mediaDevices', { value: {
            async getUserMedia() { window.calls++; throw new DOMException('denied', 'NotAllowedError'); },
        } });
    });
    await page.goto(url);
    const field = page.getByRole('textbox', { name: 'Spoken count' });
    const total = async n => assert.equal(await page.textContent('#total'), String(n));
    await page.tap('#add');
    await page.setViewportSize({ width: 320, height: 568 });
    await page.tap('[data-mode=speech]');
    assert.ok(await page.isHidden('#listen'));
    assert.ok(await field.isVisible(), 'Offer keyboard dictation without browser speech recognition');
    assert.match(await page.textContent('#guide'), /keyboard.*mic/i);
    assert.ok(await page.isDisabled('#apply'));
    // An Android keyboard can dismiss its mic without sending the page any text or error.
    await field.tap();
    assert.match(await page.textContent('#status'), /no text yet/i);
    assert.ok(await page.isVisible('#settings svg'), 'The icon-only settings button must keep its label');
    assert.match(await page.textContent('#guide'), /Android.*Apps.*Gboard.*Permissions.*Microphone/);
    assert.ok(await page.isVisible('#phrase:focus'));
    const box = await field.boundingBox();
    assert.ok(box.y + box.height <= page.viewportSize().height, 'Keep the field visible below the mic instructions');
    await field.blur();
    assert.match(await page.textContent('#status'), /no text yet/i);
    assert.ok(await page.isDisabled('#apply'));
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    assert.match(await page.textContent('#status'), /no text yet/i);
    await total(1);
    await preview(page, 'no-text');
    await page.setViewportSize(mobile);
    await field.fill('twenty');
    assert.equal(await page.textContent('#status'), '');
    assert.doesNotMatch(await page.textContent('#guide'), /Gboard/);
    await field.press('Space');
    await page.keyboard.type('one');
    await total(1);
    assert.equal(await page.textContent('#apply'), 'Set to 21');
    await preview(page, 'dictation');
    await page.tap('#apply');
    await total(21);
    assert.equal(await field.inputValue(), '');
    assert.ok(await page.isDisabled('#apply'));
    await page.tap('#undo');
    await total(1);
    await field.evaluate(input => {
        input.value = 'nine';
        input.dispatchEvent(new InputEvent('input', { isComposing: true }));
    });
    assert.ok(await page.isDisabled('#apply'));
    await field.dispatchEvent('compositionend');
    assert.equal(await page.textContent('#apply'), 'Set to 9');
    await total(1);
    for (const invalid of ['zero', 'one million', 'minus two', '3.5']) {
        await field.fill(invalid);
        assert.ok(await page.isDisabled('#apply'));
        await field.press('Enter');
        await total(1);
    }
    await field.fill('One, two, three, four.');
    await field.press('Enter');
    await total(4);
    assert.ok(await page.isVisible('#undo:focus'));
    await field.fill('ninety nine');
    await page.tap('#subtract');
    assert.equal(await field.inputValue(), '');
    assert.ok(await page.isHidden('#undo'));
    await total(3);
    await field.fill('7');
    await page.tap('[data-mode=tap]');
    await page.tap('[data-mode=speech]');
    assert.equal(await field.inputValue(), '');
    assert.equal(await page.textContent('#status'), '');
    await field.fill('eight');
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    assert.equal(await field.inputValue(), '');
    assert.equal(await page.evaluate(() => window.calls), 0);
    await page.reload();
    await total(3);
}

async function checkCounts(page, url) {
    await page.addInitScript(installTestInputs);
    await page.goto(url);
    const total = async value => {
        assert.equal(await page.textContent('#total'), String(value));
        assert.equal(await page.evaluate(() => localStorage.getItem('counter.total.v1')), String(value));
    };
    const say = async words => {
        await page.tap('#listen');
        await page.evaluate(text => window.requests.at(-1).send(text), words);
    };
    await page.tap('#add');
    await page.tap('[data-mode=speech]');
    await say('twenty eight twenty nine twenty twenty one');
    assert.equal(await page.evaluate(() => window.requests.at(-1).lang), 'en-US');
    await total(1);
    assert.match(await page.textContent('#issue'), /After 29, expected 30 but got 20/);
    assert.equal(await page.textContent('#projected'), 'Use 31');
    assert.equal(await page.textContent('#lastNumber'), 'Use 21');
    await page.evaluate(() => window.requests.at(-1).send('one'));
    await page.tap('#projected');
    await total(31);
    await page.tap('#undo');
    await total(1);
    await say('ninety nine one hundred one hundred one');
    await total(101);
    await say('90 91');
    await total(101);
    assert.match(await page.textContent('#issue'), /expected 102 but got 90/);
    await page.tap('#lastNumber');
    await total(91);
    await say('92 92');
    await page.tap('#add');
    assert.ok(await page.isHidden('#review'));
    await total(92);
    await page.tap('#keyboard');
    await page.fill('#phrase', '28, 29, 20, 21');
    await page.press('#phrase', 'Enter');
    await total(92);
    assert.ok(await page.isVisible('#review'));
    await page.fill('#phrase', '28, 29, 30, 31');
    assert.ok(await page.isHidden('#review'));
    await page.press('#phrase', 'Enter');
    await total(31);
    await page.tap('#undo');
    await total(92);
    await page.fill('#phrase', '1234');
    assert.match(await page.textContent('#issue'), /separate digits/);
    await page.tap('#lastNumber');
    await total(1234);
    await page.fill('#phrase', 'one thousand two hundred thirty five');
    await page.tap('#apply');
    await total(1235);
    await page.fill('#phrase', '1 3');
    await page.tap('[data-mode=tap]');
    assert.ok(await page.isHidden('#review'));
    await page.reload();
    await total(1235);
}

async function checkFallback(page, url) {
    await page.addInitScript(installTestInputs);
    await page.addInitScript(() => {
        Object.defineProperty(window, 'localStorage', { get() { throw Error('test'); } });
    });
    await page.goto(url);
    await page.click('[data-mode=speech]');
    assert.ok(await page.isVisible('#storage'));
    await page.tap('#listen');
    await page.evaluate(() => window.requests[0].onerror({ error: 'not-allowed' }));
    await page.tap('#keyboard');
    await page.fill('#phrase', '21');
    await page.tap('#apply');
    await page.evaluate(() => window.requests[0].send('eight'));
    assert.equal(await page.textContent('#total'), '21');
    await page.tap('#keyboard');
    assert.ok(await page.isVisible('#listen'));
    assert.ok(await page.isHidden('#phrase'));
    assert.equal(await page.evaluate(() => window.requests.length), 1);
    await page.tap('#undo');
    await page.tap('#add');
    assert.equal(await page.textContent('#total'), '1');
    await page.tap('#listen');
    await page.tap('#keyboard');
    await page.evaluate(() => window.requests[1].send('six'));
    assert.ok(await page.evaluate(() => window.requests[1].aborted));
    assert.equal(await page.textContent('#total'), '1');
    await page.fill('#phrase', 'two');
    await page.tap('#reset');
    await page.tap('dialog [value=reset]');
    await page.waitForSelector('#subtract:disabled');
    assert.equal(await page.inputValue('#phrase'), '');
    assert.ok(await page.isDisabled('#apply'));
}

let browser;
try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const rootUrl = 'http://127.0.0.1:' + server.address().port + '/counter/';
    const standalone = pathToFileURL(resolve('build/Counter.html')).href;
    browser = process.argv.includes('--firefox') ? await firefox.launch()
        : await chromium.launch({ channel: 'chrome', chromiumSandbox: true });
    for (const [check, url] of [[checkHandsFree, rootUrl], [checkHandsFree, standalone],
        [checkHandsFreeInterrupted, rootUrl],
        [checkModelSettings, rootUrl], [checkModelSettings, standalone],
        [checkSteps, rootUrl], [checkSteps, standalone],
        [checkSlowCounts, rootUrl], [checkSlowCounts, standalone],
        [checkTranscripts, rootUrl], [checkTranscripts, standalone],
        [checkCounts, rootUrl], [checkCounts, standalone],
        [checkRecording, rootUrl], [checkRecording, standalone], [checkRecordingInterrupted, rootUrl],
        [checkBlockedMic, rootUrl], [checkDictation, rootUrl],
        [checkPermission, rootUrl], [checkSmallScreens, rootUrl],
        [checkCounter, rootUrl], [checkFallback, rootUrl], [checkListening, rootUrl],
        [checkDictation, standalone], [checkPermission, standalone], [checkCounter, standalone], [checkListening, standalone]]) {
        const context = await browser.newContext({ viewport: mobile, hasTouch: true, reducedMotion: 'reduce' });
        const page = await context.newPage();
        page.setDefaultTimeout(7000);
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        try {
            await check(page, url);
            assert.deepEqual(errors, []);
            console.log(check.name, url === standalone ? 'single file' : 'served site', 'passed');
        } catch (error) {
            console.error(check.name, errors, await page.textContent('body'));
            throw error;
        } finally {
            await context.close();
        }
    }
} finally {
    await browser?.close();
    server.close();
}
