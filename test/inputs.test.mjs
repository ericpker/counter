import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CountSequence, SoundGate } from '../docs/inputs.js';

const samples = JSON.parse(readFileSync(new URL('inputs.json', import.meta.url)));
test('only the final number in a recognized count sets the total', () => {
    for (const [phrase, expected] of Object.entries(samples.speech)) {
        const reading = new CountSequence().read(phrase);
        assert.equal(reading?.last ?? null, expected, phrase);
        assert.ok(!reading?.warning, phrase);
    }
});

test('a jump, repeat or joined digit string needs a choice', () => {
    for (const { text, last, alternative, notice } of samples.review) {
        const reading = new CountSequence().read(text);
        assert.equal(reading?.last, last, text);
        assert.equal(reading.alternative, alternative, text);
        assert.ok(reading.warning?.includes(notice), text);
    }
});

test('only accepted counts establish a run between clips', () => {
    const sequence = new CountSequence();
    sequence.read('28 29');
    assert.equal(sequence.read('20 21').warning, null);
    sequence.accept(sequence.read('28'), 28);
    assert.equal(sequence.read('100').warning, null);
    sequence.accept(sequence.read('29'), 29);
    const warning = sequence.read('20 21');
    assert.equal(warning.alternative, 31);
    assert.equal(sequence.read('30 31').warning, null);
    sequence.accept(warning, 31);
    assert.equal(sequence.read('32').warning, null);
    sequence.clear();
    assert.equal(sequence.read('20 21').warning, null);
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
