import { english } from './english.js';

export const speechLanguage = english;
export const clipSeconds = 90;
// Encoders can add a little padding at the automatic recording cutoff.
export const clipTooLong = seconds => Number.isFinite(seconds) && seconds > clipSeconds + .5;

// Download only by request. Pin the worker, WebAssembly and English model separately.
const runtime = 'https://cdn.jsdelivr.net/npm/@lichess-org/vosk-browser@0.0.3/dist/';
const sampleRate = 16000;
const grammar = JSON.stringify(speechLanguage.vocabulary);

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

function recognize(worker, wasmUrl, samples, signal, progress) {
    return new Promise((resolve, reject) => {
        const recognizerId = 'count';
        const segments = [];
        let offset = 0;
        let finishing = false;
        // The pinned worker replies once per chunk, then once more for the final flush.
        // Limit working memory and let a pause end a phrase without ending the clip.
        function next() {
            if (offset === samples.length) {
                finishing = true;
                worker.postMessage({ action: 'retrieveFinalResult', recognizerId });
                return;
            }
            const data = samples.slice(offset, offset + sampleRate);
            offset += data.length;
            worker.postMessage({ action: 'audioChunk', recognizerId, sampleRate, data }, [data.buffer]);
        }
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        worker.onerror = worker.onmessageerror = () => reject(Error('Worker failed'));
        worker.onmessage = ({ data }) => {
            if (signal.aborted) return;
            if (data?.event === 'error') return reject(Error('Recognition failed'));
            if (data?.event === 'missingModel') return resolve(null);
            if (data?.event === 'load') {
                if (!samples) return resolve(true);
                progress('Reading count…');
                worker.postMessage({ action: 'create', recognizerId, sampleRate, grammar });
                next();
            }
            if (data?.event === 'partialresult') next();
            if (data?.event === 'result') {
                const text = data.result?.text;
                if (typeof text !== 'string') return reject(Error('Invalid speech result'));
                if (text.trim()) segments.push(text.trim());
                if (finishing) resolve(segments.join(' '));
                else next();
            }
        };
        worker.postMessage({ action: 'set', key: 'logLevel', value: -2 });
        worker.postMessage({ action: 'load', wasmUrl, modelUrl: speechLanguage.model });
    });
}

export async function readCount(clip, options) {
    return runModel(await samplesFrom(clip), options);
}

export function installModel(signal) {
    return runModel(null, { signal, download: true });
}

async function runModel(samples, { signal, progress, download }) {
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
        return await recognize(worker, wasmUrl, samples, signal, progress);
    } catch {
        throw Error('Could not run local recognition. Check your connection and available storage, or type the count.');
    } finally {
        worker?.terminate();
        if (scriptUrl) URL.revokeObjectURL(scriptUrl);
        if (wasmUrl) URL.revokeObjectURL(wasmUrl);
    }
}
