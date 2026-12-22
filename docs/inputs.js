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

function sequenceWarning(previous, heard, last, alternative) {
    const message = 'After ' + previous + ', expected ' + (previous + 1) + ' but got ' +
        heard + '. Last number was ' + last + '.';
    return alternative === null ? message : message + ' Counting by ones would give ' + alternative + '.';
}

// Only confirmed results can establish continuity between short recordings.
export class CountSequence {
    last = null;
    running = false;

    // Parse the untouched transcript into { values, split? } or null.
    // A split is a second reading of a single number as a run.
    constructor(parse) {
        this.parse = parse;
    }

    clear() {
        this.last = null;
        this.running = false;
    }

    accept(reading, value) {
        this.running = reading.size > 1 || value === reading.alternative || (this.last !== null && value === this.last + 1);
        this.last = value;
    }

    read(text) {
        const parsed = this.parse(text);
        if (!parsed) return null;
        const { values, split } = parsed;
        if (!values.length || !values.every(isSpokenCount)) return null;
        if (split && (values.length !== 1 || !isSpokenCount(split.last))) return null;
        const last = values.at(-1);
        const result = { last, size: values.length, warning: null, alternative: null };
        if (split && !(this.running && last === this.last + 1)) {
            result.alternative = split.last;
            result.warning = splitWarning(split);
            return result;
        }

        const before = this.running ? this.last : values[0] - 1;
        const mismatch = values.findIndex((n, index) => n !== before + index + 1);
        if (mismatch !== -1) {
            const projected = before + values.length;
            if (projected !== last && projected <= maxSpokenCount) result.alternative = projected;
            result.warning = sequenceWarning(before + mismatch, values[mismatch], last, result.alternative);
        }
        return result;
    }
}
