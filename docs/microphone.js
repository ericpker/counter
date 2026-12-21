import { SoundGate, spokenTotal } from './inputs.js';

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const Audio = window.AudioContext || window.webkitAudioContext;

export function unavailable(mode) {
    if (!window.isSecureContext) return 'Microphone use requires HTTPS or localhost.';
    if (mode === 'sounds' && (!navigator.mediaDevices?.getUserMedia || !Audio || !window.AudioWorkletNode)) {
        return 'Sound counting is unavailable in this browser. Tap still works.';
    }
    if (mode === 'speech' && !Recognition) {
        return 'This browser has no speech recognition. Try Sounds or Tap.';
    }
    return '';
}

// One object per attempt. A late permission grant or event cannot enter a new session.
export class Microphone {
    closed = false;

    constructor(callbacks) {
        this.callbacks = callbacks;
    }

    async start(mode) {
        try {
            if (mode === 'speech') this.speech();
            else await this.sounds();
        } catch (error) {
            const denied = ['NotAllowedError', 'SecurityError'].includes(error.name);
            this.finish(denied ? 'Allow microphone access to try again.' : 'Microphone unavailable. Try again.');
        }
    }

    stop() {
        if (this.closed) return;
        this.closed = true;
        clearTimeout(this.timer);
        this.stream?.getTracks().forEach(track => track.stop());
        this.node?.port.close();
        this.node?.disconnect();
        if (this.context && this.context.state !== 'closed') this.context.close();
        this.recognizer?.abort();
    }

    finish(message, number) {
        if (this.closed) return;
        this.stop();
        this.callbacks.end(message, number);
    }

    async sounds() {
        const context = this.context = new Audio();
        this.timer = setTimeout(() => this.finish('Could not start audio. Try again.'), 8000);
        await context.resume();
        if (this.closed) return;
        await context.audioWorklet.addModule(new URL('meter.js', import.meta.url));
        if (this.closed) return;
        clearTimeout(this.timer);
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (this.closed) {
            stream.getTracks().forEach(track => track.stop());
            return;
        }
        this.stream = stream;
        const track = stream.getAudioTracks()[0];
        if (!track || track.readyState !== 'live') return this.finish('Microphone disconnected.');
        track.onended = () => this.finish('Microphone disconnected.');
        context.onstatechange = () => {
            if (context.state !== 'running') this.finish('Listening interrupted.');
        };
        const node = this.node = new AudioWorkletNode(context, 'counter-level');
        node.onprocessorerror = () => this.finish('Listening interrupted.');
        const gate = new SoundGate();
        let frames = 0;
        node.port.onmessage = ({ data }) => {
            if (this.closed) return;
            if (gate.accept(data)) this.callbacks.hit();
            if (++frames % 5 === 0) this.callbacks.level(Math.min(1, data * 10));
        };
        context.createMediaStreamSource(stream).connect(node);
        node.connect(context.destination); // The processor leaves its output silent.
        this.callbacks.ready();
    }

    speech() {
        const recognition = this.recognizer = new Recognition();
        recognition.lang = 'en-US';
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.onstart = () => {
            if (!this.closed) this.callbacks.ready();
        };
        recognition.onresult = event => {
            if (this.closed) return;
            const last = event.results[event.results.length - 1];
            if (!last?.isFinal) return;
            const value = spokenTotal(last[0].transcript);
            if (value === null) this.finish('Try a count from one to ninety-nine.');
            else this.finish('Heard ' + value + '.', value);
        };
        recognition.onerror = event => {
            const denied = ['not-allowed', 'service-not-allowed'].includes(event.error);
            if (denied) this.finish('Allow microphone and speech access to try again.');
            else if (event.error === 'no-speech') this.finish('No speech heard. Try again.');
            else this.finish('Speech recognition unavailable. Try again.');
        };
        recognition.onend = () => this.finish('No number heard. Try again.');
        this.timer = setTimeout(() => this.finish('Listening timed out. Try again.'), 30000);
        recognition.start();
    }
}
