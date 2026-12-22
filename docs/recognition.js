import { countWords } from './inputs.js';

// Download only by request. Pin the worker, WebAssembly and English model separately.
const runtime = 'https://cdn.jsdelivr.net/npm/@lichess-org/vosk-browser@0.0.3/dist/';
export const model = 'https://huggingface.co/Andesprit/vosk-small/resolve/4d38d0a236510fb9877d125f2d79e7e6d8edd4a5/vosk-model-small-en-us-0.15.tar.gz';
const modelHash = 'sha256-NcM53lcto/uKUta4JnwoLfaD83DTap96ZhzUR+FVlNw=';
const sampleRate = 16000;
// Let the recognizer report unsupported words rather than forcing them into a valid count.
const grammar = JSON.stringify([...countWords, 'million', 'point',
    'negative', 'minus', 'plus', 'reset', 'clear', 'stop', '[unk]']);

async function samplesFrom(clip) {
    let audio;
    try {
        const decoder = new OfflineAudioContext(1, 1, sampleRate);
        audio = await decoder.decodeAudioData(await clip.arrayBuffer());
    } catch {
        throw Error('Could not decode this clip. Try a short WAV file or a new recording.');
    }
    if (audio.duration > 30) throw Error('Choose a clip up to 30 seconds long.');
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
    const options = { integrity: modelHash, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' };
    const setup = `
        const location = new URL(${JSON.stringify(model)});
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
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        worker.onerror = worker.onmessageerror = () => reject(Error('Worker failed'));
        worker.onmessage = ({ data }) => {
            if (data?.event === 'error') return reject(Error('Recognition failed'));
            if (data?.event === 'missingModel') return resolve(null);
            if (data?.event === 'load') {
                if (!samples) return resolve(true);
                progress('Reading count…');
                const recognizerId = 'count';
                worker.postMessage({ action: 'create', recognizerId, sampleRate, grammar });
                worker.postMessage({ action: 'audioChunk', recognizerId, sampleRate, data: samples }, [samples.buffer]);
                worker.postMessage({ action: 'retrieveFinalResult', recognizerId });
            }
            if (data?.event === 'result') resolve(data.result.text);
        };
        worker.postMessage({ action: 'set', key: 'logLevel', value: -2 });
        worker.postMessage({ action: 'load', wasmUrl, modelUrl: model });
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
