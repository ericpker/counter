import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';
import { recognizeStream } from '../docs/recognition.js';

// Feed the actual AudioWorkletProcessor across non-aligned speech and render blocks.
function recorder(sampleRate) {
    const messages = [];
    let processor;
    runInNewContext(readFileSync('docs/pcm.js', 'utf8'), {
        sampleRate, Float32Array,
        AudioWorkletProcessor: class {
            port = { postMessage: (data, transfer) => messages.push(structuredClone(data, { transfer })) };
        },
        registerProcessor: (_, Type) => { processor = new Type(); },
    });
    return {
        messages,
        send: data => processor.port.onmessage({ data }),
        audio: values => processor.process([[values]]),
    };
}

test('mic blocks conserve every sample across boundaries and flush a short tail exactly once', () => {
    for (const rate of [16000, 44100, 48000]) {
        const { messages, send, audio } = recorder(rate);
        const samples = Float32Array.from({ length: rate + 137 }, (_, i) => (i % 7919 - 3500) / 4096);
        for (let i = 0; i < samples.length; i += 128) audio(samples.subarray(i, i + 128));
        assert.equal(messages.length, 10);
        send('finish');
        send('finish');
        audio(samples);
        assert.equal(messages.pop(), 'finished');
        assert.equal(messages.at(-1).length, 137);
        const pcm = messages.flatMap(data => [...data]);
        assert.equal(pcm.length, samples.length + rate / 4);
        assert.ok(pcm.splice(0, rate / 4).every(n => n === 0), 'pad the opening word');
        assert.ok(samples.every((n, i) => pcm[i] === n * 32768), 'preserve the complete signal in order');
    }
});

test('a stalled consumer cannot keep accumulating mic audio', () => {
    const { messages, audio, send } = recorder(16000);
    const block = new Float32Array(1600);
    for (let i = 0; i < 100; i++) {
        audio(block);
        assert.equal(messages.pop().length, i ? block.length : block.length + 4000);
        send('ack');
    }
    for (let i = 0; i < 200; i++) audio(block);
    assert.equal(messages.pop(), 'overload');
    assert.equal(messages.length, 20);
    send('finish');
    assert.equal(messages.length, 20);
});

function model(t) {
    // The pinned worker replies once per block, even during silence.
    const Worker = class {
        constructor() { this.sent = []; context.current = this; }
        postMessage(message) { this.sent.push(message); }
        reply(event, result) { this.onmessage({ data: { event, result } }); }
        terminate() { this.ended = true; }
    };
    const context = { Worker, WebAssembly };
    globalThis.window = context;
    globalThis.Worker = Worker;
    t.after(() => { delete globalThis.window; delete globalThis.Worker; });
    t.mock.method(globalThis, 'fetch', async url => {
        assert.match(url, /\/vosk\.(worker\.js|wasm)$/);
        return new Response('fixture');
    });
    return context;
}

test('one recognizer spans all blocks and flushes only after all acknowledgements', async t => {
    const context = model(t);
    const results = [];
    const output = recognizeStream({
        sampleRate: 44100,
        ready(send) {
            for (let i = 0; i < 4; i++) send(new Float32Array(4410));
            send(null);
        },
        reply: (text, final) => results.push([text, final]),
    }, new AbortController().signal);
    await setImmediate();
    const worker = context.current;
    worker.reply('load');
    const actions = () => worker.sent.map(m => m.action);
    assert.deepEqual(actions(), ['set', 'load', 'create', ...Array(4).fill('audioChunk')]);
    assert.ok(worker.sent.slice(2).every(m => m.sampleRate === 44100));
    const vocabulary = JSON.parse(worker.sent[2].grammar);
    for (const phrase of ['do not add', "don't add", 'never add', 'cancel', 'at ten', 'one two']) {
        assert.ok(vocabulary.includes(phrase), phrase);
    }
    worker.reply('partialresult', { partial: 'a' });
    worker.reply('partialresult', { partial: 'add' });
    worker.reply('result', { text: 'add ten' });
    assert.equal(actions().at(-1), 'audioChunk');
    worker.reply('result', { text: '' });
    assert.equal(actions().at(-1), 'retrieveFinalResult');
    worker.reply('result', { text: 'add six' });
    assert.equal(await output, 'add six');
    assert.deepEqual(results, [['a', false], ['add', false], ['add ten', true], ['', true]]);
    assert.ok(worker.ended);
});

test('model eviction and cancellation leave no worker or late speech result', async t => {
    const context = model(t);
    const controller = new AbortController();
    const replies = [];
    const source = {
        sampleRate: 48000,
        ready(send) { send(new Float32Array(4800)); },
        reply: text => replies.push(text),
    };
    const missing = recognizeStream(source, controller.signal);
    await setImmediate();
    context.current.reply('missingModel');
    assert.equal(await missing, null);
    assert.deepEqual(context.current.sent.map(m => m.action), ['set', 'load']);
    assert.ok(context.current.ended);

    const listening = recognizeStream(source, controller.signal);
    await setImmediate();
    const worker = context.current;
    worker.reply('load');
    controller.abort();
    worker.reply('result', { text: 'add ten' });
    await assert.rejects(listening);
    assert.deepEqual(replies, []);
    assert.ok(worker.ended);
});
