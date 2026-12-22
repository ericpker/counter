import { Microphone, unavailable } from './microphone.js';
import { recognizeStream } from './recognition.js';

// One explicit foreground attempt. Keep only pending blocks, never an audio clip.
export class SpeechStream {
    controller = new AbortController();
    started = false;
    finishing = false;
    partial = '';

    constructor(callbacks) {
        this.callbacks = callbacks;
        this.mic = new Microphone({ end: message => this.end(message) });
    }

    async start() {
        if (this.started || this.controller.signal.aborted) return;
        this.started = true;
        const reason = unavailable('stream');
        if (reason) return this.end(reason);
        try {
            // Use the actual input rate. The English model permits downsampling.
            const rate = this.mic.prepareAudio();
            if (rate < 16000) return this.end('Microphone sample rate too low. Try Record.');
            this.watch(30000, 'Local model took too long to load. Check your connection and try again.');
            this.callbacks.progress('Loading English speech model…');
            const text = await recognizeStream({
                sampleRate: rate,
                ready: send => this.listen(send),
                reply: (words, final) => {
                    if (!this.finishing) {
                        this.mic.node.port.postMessage('ack');
                        this.watch(5000, 'Listening stalled. Try again or use Record.');
                    }
                    this.report(words, final);
                },
            }, this.controller.signal);
            if (text === null) return this.end('Model missing. Download English in Speech settings.');
            this.report(text, true);
            this.end('');
        } catch {
            this.end('Local recognition failed. Check your connection and Speech settings.');
        }
    }

    async listen(send) {
        clearTimeout(this.timer);
        if (this.controller.signal.aborted) return;
        // Model loading can outlast focus. Check before triggering a permission prompt.
        if (document.hidden || !document.hasFocus()) return this.end('Listening interrupted.');
        this.callbacks.progress('Waiting for microphone…');
        try {
            const node = await this.mic.openWorklet('counter-speech', new URL('pcm.js', import.meta.url));
            if (this.mic.closed || !node) return;
            this.mic.stream.getAudioTracks()[0].onmute = () => {
                if (!this.finishing) this.end('Microphone muted. Check the count before restarting.');
            };
            node.port.onmessage = ({ data }) => {
                if (this.mic.closed) return;
                if (data === 'overload') return this.end('Speech processing fell behind. Try Record instead.');
                if (data === 'finished') {
                    // Drain the last short block, then pad a word spoken just before Stop.
                    this.mic.stop();
                    send(new Float32Array(Math.round(this.mic.context.sampleRate / 4)));
                    send(null);
                } else send(data);
            };
            this.watch(5000, 'No microphone audio. Try again or use Record.');
            this.callbacks.ready();
        } catch {
            this.end('Could not start audio. Try Record or use another browser.');
        }
    }

    report(text, final) {
        if (this.controller.signal.aborted) return;
        const partial = final ? '' : text;
        if (this.partial !== partial) {
            this.partial = partial;
            this.callbacks.partial?.(partial);
        }
        if (final && text && !this.controller.signal.aborted) this.callbacks.segment(text);
    }

    watch(delay, message) {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.end(message), delay);
    }

    finish() {
        if (this.controller.signal.aborted || this.finishing) return;
        if (!this.mic.node) return this.end('');
        this.finishing = true;
        this.watch(5000, 'Could not finish reading the last phrase. Check the words.');
        this.mic.node.port.postMessage('finish');
        this.mic.stream.getTracks().forEach(track => track.stop());
    }

    cancel() {
        clearTimeout(this.timer);
        this.controller.abort();
        this.mic.stop();
    }

    end(message) {
        if (this.controller.signal.aborted) return;
        this.cancel();
        this.callbacks.end(message);
    }
}
