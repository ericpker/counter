import { SoundGate } from './inputs.js';
import { clipSeconds, speechLanguage } from './recognition.js';

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const Audio = window.AudioContext || window.webkitAudioContext;

// The user agent only changes the directions. Access still depends on the actual request.
function micHelp() {
    if (/Android/i.test(navigator.userAgent)) {
        const app = /Firefox\//i.test(navigator.userAgent) ? 'Firefox' : 'your browser';
        return 'No prompt? In Android Settings → Apps → ' + app +
            ' → Permissions, allow Microphone. Retry and allow this site.';
    }
    return 'Allow your browser to use the mic in device settings, then allow this site and retry.';
}

export const micBlocked = 'Mic blocked. ' + micHelp();

export function unavailable(mode) {
    if (!window.isSecureContext) return 'Microphone use requires HTTPS or localhost.';
    const worklet = mode === 'sounds' || mode === 'stream';
    if (worklet && !navigator.mediaDevices?.getUserMedia) {
        return 'This browser cannot request a microphone here. Open the live website or use Tap.';
    }
    if (worklet && (!Audio || !window.AudioWorkletNode)) {
        if (mode === 'stream') return 'Hands-free unavailable here. Try Record or type a count.';
        return 'This browser cannot process sound levels. Try Tap or the Android app.';
    }
    if (mode === 'speech' && !Recognition) {
        return 'Browser speech recognition is unavailable.';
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
            else if (mode === 'record') await this.record();
            else await this.sounds();
        } catch {
            this.finish(mode === 'speech' ? 'Could not start speech recognition. Try the keyboard.'
                : 'Could not start audio. Reload the page and try again.');
        }
    }

    stop() {
        if (this.closed) return;
        this.closed = true;
        clearTimeout(this.timer);
        if (this.recorder?.state === 'recording') this.recorder.stop();
        this.stream?.getTracks().forEach(track => track.stop());
        this.node?.port.close();
        this.node?.disconnect();
        if (this.context && this.context.state !== 'closed') this.context.close();
        this.recognizer?.abort();
    }

    finish(message, result) {
        if (this.closed) return;
        this.stop();
        this.callbacks.end(message, result);
    }

    async requestMicrophone() {
        this.timer = setTimeout(() => this.finish('No response. ' + micHelp()), 30000);
        let stream;
        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (error) {
            if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
                this.finish(micBlocked);
            } else if (error.name === 'NotFoundError') {
                this.finish('No microphone found. Connect one and try again.');
            } else {
                this.finish('Mic unavailable. Close other apps using it and try again.');
            }
            return;
        }
        if (this.closed) {
            stream.getTracks().forEach(track => track.stop());
            return;
        }
        this.stream = stream;
        const track = stream.getAudioTracks()[0];
        if (!track || track.readyState !== 'live') return this.finish('Microphone disconnected.');
        track.onended = () => this.finish('Microphone disconnected.');
        clearTimeout(this.timer);
        this.callbacks.granted?.();
        this.timer = setTimeout(() => this.finish('Audio did not start. Retry or use Tap.'), 8000);
    }

    // Resume during the gesture. Some browsers wait for permission, so never
    // wait for this promise before requesting the microphone.
    prepareAudio() {
        const context = this.context = new Audio();
        this.running = context.resume().catch(() => this.finish('Could not start audio. Try again.'));
        return context.sampleRate;
    }

    async openWorklet(name, url) {
        if (!this.context) this.prepareAudio();
        const context = this.context;
        await Promise.all([this.requestMicrophone(), this.running]);
        if (this.closed) return;
        await context.audioWorklet.addModule(url);
        if (this.closed) return;
        clearTimeout(this.timer);
        if (context.state !== 'running') return this.finish('Listening interrupted.');
        context.onstatechange = () => {
            if (context.state !== 'running') this.finish('Listening interrupted.');
        };
        const node = this.node = new AudioWorkletNode(context, name);
        node.onprocessorerror = () => this.finish('Listening interrupted.');
        context.createMediaStreamSource(this.stream).connect(node);
        node.connect(context.destination); // Both processors leave their output silent.
        return node;
    }

    async sounds() {
        const node = await this.openWorklet('counter-level', new URL('meter.js', import.meta.url));
        if (this.closed || !node) return;
        const gate = new SoundGate();
        let frames = 0;
        node.port.onmessage = ({ data }) => {
            if (this.closed) return;
            if (gate.accept(data)) this.callbacks.hit();
            if (++frames % 5 === 0) this.callbacks.level(Math.min(1, data * 10));
        };
        this.callbacks.ready();
    }

    async record() {
        await this.requestMicrophone();
        if (this.closed) return;
        const recorder = this.recorder = new MediaRecorder(this.stream);
        const parts = [];
        recorder.ondataavailable = event => {
            if (!this.closed && event.data.size) parts.push(event.data);
        };
        recorder.onerror = () => this.finish('Recording failed. Try again or open an audio file.');
        recorder.onstop = () => {
            if (this.closed) return;
            if (!parts.length) return this.finish('Recording was empty. Try again.');
            this.finish('', new Blob(parts, { type: parts[0].type || recorder.mimeType }));
        };
        recorder.start();
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.finishRecording(), clipSeconds * 1000);
        this.callbacks.ready();
    }

    // Stop the mic now. The browser sends the last audio data before its stop event.
    finishRecording() {
        if (this.closed || this.recorder?.state !== 'recording') return;
        clearTimeout(this.timer);
        this.recorder.stop();
        this.stream.getTracks().forEach(track => track.stop());
        this.timer = setTimeout(() => this.finish('Could not finish recording. Try again.'), 5000);
    }

    speech() {
        const recognition = this.recognizer = new Recognition();
        recognition.lang = speechLanguage.locale;
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.onstart = () => {
            if (!this.closed) this.callbacks.ready();
        };
        recognition.onresult = event => {
            if (this.closed) return;
            const parts = Array.from(event.results);
            if (!parts.length || parts.some(part => !part?.isFinal)) return;
            this.finish('', parts.map(part => part[0].transcript.trim()).join(' '));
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
