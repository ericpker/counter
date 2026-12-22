import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { english } from '../docs/english.js';
import { CountSequence, SoundGate } from '../docs/inputs.js';

const samples = JSON.parse(readFileSync(new URL('inputs.json', import.meta.url)));
test('English keeps every number in order and marks ambiguous runs', () => {
    for (const { text, values, split = null } of samples.parserExamples) {
        assert.deepEqual(english.parse(text), { values, split }, text);
    }
});

test('only the final number in a recognized count sets the total', () => {
    for (const [phrase, expected] of Object.entries(samples.speech)) {
        const reading = new CountSequence(english.parse).read(phrase);
        assert.equal(reading?.last ?? null, expected, phrase);
        assert.ok(!reading?.warning, phrase);
    }
});

test('a jump, repeat or joined digit string needs a choice', () => {
    for (const { text, last, alternative, notice } of samples.review) {
        const reading = new CountSequence(english.parse).read(text);
        assert.equal(reading?.last, last, text);
        assert.equal(reading.alternative, alternative, text);
        assert.ok(reading.warning?.includes(notice), text);
    }
});

test('only accepted counts establish a run between clips', () => {
    const sequence = new CountSequence(english.parse);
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

test('counting by tens checks the interval without scaling spoken numbers', () => {
    const sequence = new CountSequence(english.parse);
    assert.equal(sequence.step, 1);
    sequence.step = 10;
    for (const { text, last, alternative = null, notice } of samples.tens) {
        const reading = sequence.read(text);
        assert.equal(reading?.last, last, text);
        assert.equal(reading.alternative, alternative, text);
        if (notice) assert.ok(reading.warning?.includes(notice), text);
        else assert.equal(reading.warning, null, text);
    }
});

test('tens continue across clips and changing steps clears the previous run', () => {
    const sequence = new CountSequence(english.parse);
    sequence.step = 10;
    sequence.accept(sequence.read('90'), 90);
    sequence.accept(sequence.read('100'), 100);
    sequence.step = 10;
    assert.equal(sequence.read('110 120').warning, null);
    const jump = sequence.read('120 130');
    assert.equal(jump.alternative, 120);
    sequence.accept(jump, 120);
    assert.equal(sequence.read('130').warning, null);
    assert.throws(() => { sequence.step = 2; }, RangeError);
    assert.equal(sequence.read('140').alternative, 130);
    sequence.step = 1;
    assert.equal(sequence.read('1 2').warning, null);
    sequence.accept(sequence.read('1 2'), 2);
    sequence.step = 10;
    assert.equal(sequence.read('10 20').warning, null);
});

test('explicit additions preview every term or reject the whole phrase', () => {
    const sequence = new CountSequence(english.parse, english.parseAddition);
    for (const step of [1, 10]) {
        sequence.step = step;
        for (const { text, total, last, calculation } of samples.additions) {
            const reading = sequence.read(text, total);
            if (last === undefined) {
                assert.equal(reading, null, text);
                continue;
            }
            assert.equal(reading?.last, last, text);
            assert.equal(reading.calculation, calculation, text);
            assert.equal(reading.warning, null, text);
            assert.equal(reading.alternative, null, text);
        }
    }
});

test('only accepting an addition ends the previous run', () => {
    assert.equal(new CountSequence(english.parse).read('add 6', 20), null);
    const sequence = new CountSequence(english.parse, english.parseAddition);
    const run = sequence.read('19 20');
    assert.equal(run.calculation, null);
    sequence.accept(run, 20);
    const proposal = sequence.read('add six', 20);
    assert.equal(proposal.calculation, '20 + 6 = 26');
    assert.equal(sequence.read('32').alternative, 21);
    sequence.accept(proposal, 26);
    assert.equal(sequence.read('32').warning, null);
});

test('only an expected next number resolves a split automatically', () => {
    const sequence = new CountSequence(english.parse);
    sequence.accept(sequence.read('121 122'), 122);
    assert.equal(sequence.read('123').warning, null);
    sequence.clear();
    const split = sequence.read('123');
    assert.equal(split.alternative, 3);
    sequence.accept(split, 3);
    assert.equal(sequence.read('4').warning, null);
    assert.equal(sequence.read('5').alternative, 4);
});

test('the parser gets the original text and supplies counts without English fallback', () => {
    const sequence = new CountSequence(text => {
        const values = samples.testNotation[text];
        return values ? { values } : null;
    });
    const start = sequence.read('２８・２９…');
    assert.equal(start?.last, 29);
    sequence.accept(start, 29);
    for (const invalid of ['thirty', 'empty', 'too low', 'too high']) {
        assert.equal(sequence.read(invalid), null, invalid);
    }
    const warning = sequence.read('２０・２１');
    assert.equal(warning.last, 21);
    assert.equal(warning.alternative, 31);
    assert.match(warning.warning, /expected 30 but got 20/);
    sequence.accept(warning, 31);
    assert.equal(sequence.read('３２').warning, null);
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
