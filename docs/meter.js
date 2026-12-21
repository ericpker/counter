/* global sampleRate */
// Emit levels only. Do not retain, forward or play microphone samples.
class LevelMeter extends AudioWorkletProcessor {
    frame = Math.round(sampleRate / 100);
    sum = 0;
    size = 0;

    process(inputs) {
        const samples = inputs[0]?.[0];
        if (samples) {
            for (const value of samples) {
                this.sum += value * value;
                if (++this.size === this.frame) {
                    this.port.postMessage(Math.sqrt(this.sum / this.frame));
                    this.sum = this.size = 0;
                }
            }
        }
        return true;
    }
}
registerProcessor('counter-level', LevelMeter);
