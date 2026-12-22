// Both clients use the same 10 ms RMS frames and examples in test/inputs.json.
export class SoundGate {
    quiet = 0;
    since = 13;
    armed = true;

    accept(rms) {
        this.since++;
        this.quiet = rms < 0.016 ? this.quiet + 1 : 0;
        if (this.quiet >= 6) this.armed = true;
        if (!this.armed || rms < 0.035) return false;
        this.armed = false;
        if (this.since < 13) return false;
        this.since = 0;
        return true;
    }
}

const maxSpokenCount = 999999;
function isSpokenCount(value) {
    return Number.isInteger(value) && value >= 1 && value <= maxSpokenCount;
}

function splitWarning({ source, digits, last }) {
    const kind = digits ? 'digits' : 'counts';
    return 'Is ' + source + ' one number? As separate ' + kind + ' it ends at ' + last + '.';
}

function sequenceWarning(previous, heard, last, alternative, step) {
    const unit = step === 10 ? 'tens' : 'ones';
    const message = 'After ' + previous + ', expected ' + (previous + step) + ' but got ' +
        heard + '. Last number was ' + last + '.';
    return alternative === null ? message : message + ' Counting by ' + unit + ' would give ' + alternative + '.';
}

// Only confirmed results can establish continuity between short recordings.
export class CountSequence {
    #step = 1;
    last = null;
    running = false;

    // Parse the untouched transcript into { values, split? } or null.
    // A split is a second reading of a single number as a run.
    constructor(parse, parseAddition) {
        this.parse = parse;
        this.parseAddition = parseAddition;
    }

    get step() {
        return this.#step;
    }

    set step(value) {
        if (value !== 1 && value !== 10) throw new RangeError('Choose 1 or 10.');
        if (value !== this.#step) this.clear();
        this.#step = value;
    }

    clear() {
        this.last = null;
        this.running = false;
    }

    accept(reading, value) {
        if (reading.calculation) return this.clear();
        this.running = reading.size > 1 || value === reading.alternative ||
            (this.last !== null && value === this.last + this.step);
        this.last = value;
    }

    #readAddition(text, total) {
        const addition = this.parseAddition?.(text);
        if (!addition) return null;
        const { relative, terms } = addition;
        if (terms.length < (relative ? 1 : 2) || !terms.every(isSpokenCount)) return null;
        if (relative && total !== 0 && !isSpokenCount(total)) return null;
        const values = relative ? [total, ...terms] : terms;
        const last = values.reduce((sum, n) => sum + n, 0);
        if (!isSpokenCount(last)) return null;
        const calculation = values.join(' + ') + ' = ' + last;
        return { last, size: 1, calculation, warning: null, alternative: null };
    }

    read(text, total = 0) {
        const parsed = this.parse(text);
        if (!parsed) return this.#readAddition(text, total);
        const { values, split } = parsed;
        if (!values.length || !values.every(isSpokenCount)) return null;
        if (split && (values.length !== 1 || !isSpokenCount(split.last))) return null;
        const last = values.at(-1);
        const result = { last, size: values.length, calculation: null, warning: null, alternative: null };
        if (split && !(this.running && last === this.last + this.step)) {
            result.alternative = split.last;
            result.warning = splitWarning(split);
            return result;
        }

        const before = this.running ? this.last : values[0] - this.step;
        const mismatch = values.findIndex((n, index) => n !== before + (index + 1) * this.step);
        if (mismatch !== -1) {
            const projected = before + values.length * this.step;
            if (projected !== last && projected <= maxSpokenCount) result.alternative = projected;
            result.warning = sequenceWarning(before + mismatch * this.step, values[mismatch], last,
                result.alternative, this.step);
        }
        return result;
    }
}
