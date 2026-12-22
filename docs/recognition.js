import { english } from './english.js';

export const speechLanguage = english;
export const clipSeconds = 90;
// Encoders can add a little padding at the automatic recording cutoff.
export const clipTooLong = seconds => Number.isFinite(seconds) && seconds > clipSeconds + .5;

// Download only by request. Pin the worker, WebAssembly and English model separately.
const runtime = 'https://cdn.jsdelivr.net/npm/@lichess-org/vosk-browser@0.0.3/dist/';
const sampleRate = 16000;

async function samplesFrom(clip) {
    let audio;
    try {
        const decoder = new OfflineAudioContext(1, 1, sampleRate);
        audio = await decoder.decodeAudioData(await clip.arrayBuffer());
    } catch {
        throw Error('Could not decode this clip. Try a short WAV file or a new recording.');
    }
    if (clipTooLong(audio.duration)) throw Error('Choose a clip up to ' + clipSeconds + ' seconds long.');
    // Vosk expects mono samples in the 16-bit PCM range. Pad both ends of short words.
    const pad = sampleRate / 4;
    const samples = new Float32Array(audio.length + 2 * pad);
    for (let channel = 0; channel < audio.numberOfChannels; channel++) {
        const data = audio.getChannelData(channel);
        for (let i = 0; i < data.length; i++) {
            samples[pad + i] += data[i] * 32768 / audio.numberOfChannels;
        }
    }
    if (!samples.some(value => Math.abs(value) > 32)) throw Error('Too quiet. Try speaking closer to the microphone.');
    return samples;
}

async function asset(name, integrity, signal) {
    const response = await fetch(runtime + name, {
        signal, integrity, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'force-cache',
    });
    if (!response.ok) throw Error('Download failed');
    return response.blob();
}

// Vosk uses the model URL as its IndexedDB cache key. Give its module a valid URL base
// even on file:// (blob:null/…), and restrict its fetches to the two pinned inputs.
function workerSource(script, wasmUrl, download) {
    const options = { integrity: speechLanguage.modelHash, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' };
    const setup = `
        const location = new URL(${JSON.stringify(speechLanguage.model)});
        const fetch = url => {
            if (url === ${JSON.stringify(wasmUrl)}) return self.fetch(url);
            if (url !== location.href) throw Error('Unexpected model URL');
            if (!${download}) {
                self.postMessage({ event: 'missingModel' });
                throw Error('Model no longer cached');
            }
            return self.fetch(url, ${JSON.stringify(options)});
        };
    `;
    return new Blob([setup, script], { type: 'text/javascript' });
}

// The pinned worker replies once per audio block and once to the final flush.
// Keep one recognizer across pauses. A result finalizes a phrase, not the input.
function recognize(worker, wasmUrl, source, signal) {
    return new Promise((resolve, reject) => {
        const recognizerId = 'count';
        let pending = 0;
        let finishing = false;
        function flush() {
            worker.postMessage({ action: 'retrieveFinalResult', recognizerId });
        }
        function send(data) {
            if (signal.aborted || finishing) return;
            if (data === null) {
                finishing = true;
                if (!pending) flush();
                return;
            }
            pending++;
            worker.postMessage({ action: 'audioChunk', recognizerId, sampleRate: source.sampleRate, data }, [data.buffer]);
        }
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        worker.onerror = worker.onmessageerror = () => reject(Error('Worker failed'));
        worker.onmessage = ({ data }) => {
            if (signal.aborted) return;
            if (data?.event === 'error') return reject(Error('Recognition failed'));
            if (data?.event === 'missingModel') return resolve(null);
            if (data?.event === 'load') {
                if (!source) return resolve(true);
                const grammar = JSON.stringify(source.vocabulary);
                worker.postMessage({ action: 'create', recognizerId, sampleRate: source.sampleRate, grammar });
                source.ready(send);
            }
            if (data?.event !== 'partialresult' && data?.event !== 'result') return;
            const final = data.event === 'result';
            const text = final ? data.result?.text : data.result?.partial;
            if (typeof text !== 'string') return reject(Error('Invalid speech result'));
            if (!pending) {
                if (finishing && final) resolve(text.trim());
                else reject(Error('Unexpected speech result'));
                return;
            }
            pending--;
            const drained = finishing && !pending;
            source.reply(text.trim(), final);
            if (drained) flush();
        };
        worker.postMessage({ action: 'set', key: 'logLevel', value: -2 });
        worker.postMessage({ action: 'load', wasmUrl, modelUrl: speechLanguage.model });
    });
}

export function recognizeStream(source, signal) {
    return runModel({ ...source, vocabulary: speechLanguage.handsFreeVocabulary }, { signal, download: false });
}

export async function readCount(clip, options) {
    const samples = await samplesFrom(clip);
    const segments = [];
    let offset = 0;
    let feed;
    function next() {
        if (offset === samples.length) return feed(null);
        const data = samples.slice(offset, offset + sampleRate);
        offset += data.length;
        feed(data);
    }
    const tail = await runModel({
        vocabulary: speechLanguage.vocabulary,
        sampleRate,
        ready(send) {
            options.progress('Reading count…');
            feed = send;
            next();
        },
        reply(text, final) {
            if (final && text) segments.push(text);
            next();
        },
    }, options);
    if (tail === null) return null;
    if (tail) segments.push(tail);
    return segments.join(' ');
}

export function installModel(signal) {
    return runModel(null, { signal, download: true });
}

async function runModel(source, { signal, progress, download }) {
    signal.throwIfAborted();
    if (!window.Worker || !window.WebAssembly || !('integrity' in Request.prototype)) {
        throw Error('Local recognition is unavailable here. Try a recent browser or enter the count by hand.');
    }
    progress?.('Loading English speech model…');
    let worker, scriptUrl, wasmUrl;
    try {
        const [script, wasm] = await Promise.all([
            asset('vosk.worker.js', 'sha256-JMIVpOKrIohUFZb0PI/XibTCPJoevo4J4W2ocRdqgus=', signal),
            asset('vosk.wasm', 'sha256-4qMxlurNbNfYYzkvh3uTYGZNdhTOl83fneW15jfizPk=', signal),
        ]);
        signal.throwIfAborted();
        wasmUrl = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }));
        scriptUrl = URL.createObjectURL(workerSource(script, wasmUrl, download));
        worker = new Worker(scriptUrl, { type: 'module' });
        return await recognize(worker, wasmUrl, source, signal);
    } catch {
        throw Error('Could not run local recognition. Check your connection and available storage, or type the count.');
    } finally {
        worker?.terminate();
        if (scriptUrl) URL.revokeObjectURL(scriptUrl);
        if (wasmUrl) URL.revokeObjectURL(wasmUrl);
    }
}
