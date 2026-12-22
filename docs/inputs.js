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

const small = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
export const countWords = [...small, ...tens, 'hundred', 'thousand', 'and'];

// A group is an English number from 1 to 999, on either side of "thousand".
// Leave the multiplier of the next number intact in phrases like "one hundred one hundred one".
function group(words, start, thousands = 0) {
    let i = start;
    const unit = () => {
        const value = small.indexOf(words[i]);
        return value > 0 && value < 10 ? value : 0;
    };
    // Only a tail looks ahead. In "twenty one thousand twenty one thousand one",
    // the second "twenty one" belongs to the next number, not the first tail.
    const repeatsPrefix = () => {
        if (!thousands) return false;
        const [head, end] = group(words, i);
        return head === thousands && words[end] === 'thousand';
    };
    const startsNext = () => words[i + 1] === 'hundred' || (thousands && words[i + 1] === 'thousand');
    if (repeatsPrefix()) return [0, i];
    let value = 0;
    if (unit() && words[i + 1] === 'hundred' && !(thousands && words[i + 2] === 'thousand')) {
        value = unit() * 100;
        i += 2;
        if (repeatsPrefix()) return [value, i];
    }
    const rest = i;
    if (value && words[i] === 'and') i++;
    const ten = tens.indexOf(words[i]);
    const low = small.indexOf(words[i]);
    if (startsNext() || (ten < 0 && low < 1)) return [value, rest];
    i++;
    if (ten < 0) return [value + low, i];
    value += (ten + 2) * 10;
    if (unit() && !startsNext()) {
        value += unit();
        i++;
    }
    return [value, i];
}

const literal = /^[1-9]\d{0,5}$/;
function runLength(values) {
    let length = 1;
    while (length < values.length && values[length] === values[length - 1] + 1) length++;
    return length;
}

function numbers(text) {
    const values = [];
    // A grouped literal such as "1,234" differs from a list such as "1, 2, 3, 4".
    const source = text.replace(/(^|\s)([1-9]\d{0,2}),(\d{3})(?=,?(?:\s|$))/g, '$1$2$3')
        .replace(/([a-z])-([a-z])/g, '$1 $2');
    for (const phrase of source.split(',')) {
        const words = phrase.trim().split(/\s+/);
        let i = 0;
        while (i < words.length) {
            if (literal.test(words[i])) {
                values.push(Number(words[i++]));
                continue;
            }
            const [head, end] = group(words, i);
            if (!head) return null;
            i = end;
            if (words[i] !== 'thousand') {
                values.push(head);
                continue;
            }
            i++;
            const and = words[i] === 'and';
            const [tail, next] = group(words, and ? i + 1 : i, head);
            if (and && !tail) return null;
            values.push(head * 1000 + tail);
            i = next;
        }
    }
    // Dictation can drop just one space in a list like "98, 99,100".
    // Keep explicit spaces between grouped numbers such as "1,234 235".
    if (text !== source && values.length > 1) {
        const parts = text.split(/,\s*/);
        if (parts.every(part => literal.test(part))) {
            const separate = parts.map(Number);
            if (runLength(separate) > runLength(values)) return separate;
        }
    }
    return values;
}

// Only confirmed results can establish continuity between short recordings.
export class CountSequence {
    last = null;
    running = false;

    clear() {
        this.last = null;
        this.running = false;
    }

    accept(reading, value) {
        this.running = reading.size > 1 || value === reading.alternative || (this.last !== null && value === this.last + 1);
        this.last = value;
    }

    read(text) {
        const source = text.toLowerCase().trim().replace(/(?:\.\.\.|[.!?…])$/, '');
        const values = numbers(source);
        if (!values) return null;
        const last = values.at(-1);
        const result = { last, size: values.length, warning: null, alternative: null };
        // An isolated "1234" or "99,100" can also be a run with missing spaces.
        const digits = /^\d{3,6}$/.test(source) && '123456789'.includes(source);
        const pair = /^\d{2,3},[1-9]\d{2}$/.test(source) && runLength(source.split(',').map(Number)) === 2;
        if ((digits || pair) && !(this.running && last === this.last + 1)) {
            result.alternative = last % (digits ? 10 : 1000);
            const kind = digits ? 'digits' : 'counts';
            result.warning = 'Is ' + source + ' one number? As separate ' + kind + ' it ends at ' + result.alternative + '.';
            return result;
        }

        const before = this.running ? this.last : values[0] - 1;
        const mismatch = values.findIndex((n, index) => n !== before + index + 1);
        if (mismatch !== -1) {
            const previous = before + mismatch;
            const projected = before + values.length;
            result.warning = 'After ' + previous + ', expected ' + (previous + 1) + ' but got ' +
                values[mismatch] + '. Last number was ' + last + '.';
            if (projected !== last && projected <= 999999) {
                result.alternative = projected;
                result.warning += ' Counting by ones would give ' + projected + '.';
            }
        }
        return result;
    }
}
