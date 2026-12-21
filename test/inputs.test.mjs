import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spokenTotal, SoundGate } from '../docs/inputs.js';

const samples = JSON.parse(readFileSync(new URL('inputs.json', import.meta.url)));
test('only the final number in a recognized count sets the total', () => {
    for (const [phrase, expected] of Object.entries(samples.speech)) {
        assert.equal(spokenTotal(phrase), expected, JSON.stringify(phrase));
    }
});

for (const sample of samples.sounds) {
    test(sample.case, () => {
        const gate = new SoundGate();
        let count = 0;
        for (const [frames, rms] of sample.runs) {
            for (let i = 0; i < frames; i++) if (gate.accept(rms)) count++;
        }
        assert.equal(count, sample.count);
    });
}
