/* global sampleRate */
// Hands-free only. One acknowledgement per processed 100 ms block bounds both
// message queues, even if the page or speech worker stops responding.
class SpeechInput extends AudioWorkletProcessor {
    length = Math.round(sampleRate / 10);
    // Like Record, give the recognizer quiet context for an immediate “add”.
    size = Math.round(sampleRate / 4);
    block = new Float32Array(this.size + this.length);
    pending = 0;
    closed = false;

    constructor() {
        super();
        this.port.onmessage = ({ data }) => {
            if (this.closed) return;
            if (data === 'ack') this.pending--;
            if (data === 'finish') {
                if (this.size) this.send(this.block.slice(0, this.size));
                this.closed = true;
                this.port.postMessage('finished');
            }
        };
    }

    send(data) {
        this.pending++;
        this.port.postMessage(data, [data.buffer]);
    }

    process(inputs) {
        if (this.closed) return false;
        const samples = inputs[0]?.[0];
        if (!samples) return true;
        for (const value of samples) {
            this.block[this.size++] = value * 32768; // Vosk expects the PCM16 range.
            if (this.size === this.block.length) {
                if (this.pending >= 20) {
                    this.closed = true;
                    this.port.postMessage('overload');
                    return false;
                }
                const next = new Float32Array(this.length);
                this.send(this.block);
                this.block = next;
                this.size = 0;
            }
        }
        return true;
    }
}
registerProcessor('counter-speech', SpeechInput);
