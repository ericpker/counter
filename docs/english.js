const small = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');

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
    if (values.length < 2) return values.length;
    const step = values[1] - values[0];
    if (step !== 1 && step !== 10) return 1;
    let length = 1;
    while (length < values.length && values[length] === values[length - 1] + step) length++;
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

function parseEnglish(text) {
    const source = text.toLowerCase().trim().replace(/(?:\.\.\.|[.!?…])$/, '');
    const values = numbers(source);
    if (!values) return null;

    // “Nine hundred ninety one thousand” can straddle the thousand boundary.
    // Only a longer run establishes the split. Offer both readings in isolation.
    if (values.includes(991000)) {
        const boundary = /\bnine\s+hundred\s+(?:and\s+)?ninety\s+one\s+thousand\b/;
        const separate = numbers(source.replace(boundary, '990, 1000'));
        if (separate && runLength(separate) > runLength(values)) {
            if (values.length > 1) return { values: separate, split: null };
            return { values, split: { source, digits: false, last: 1000 } };
        }
    }

    // An isolated "1234" or "99,100" can also be a run with missing spaces.
    const digits = /^\d{3,6}$/.test(source) && '123456789'.includes(source);
    const pair = /^\d{2,3},[1-9]\d{2}$/.test(source) && runLength(source.split(',').map(Number)) === 2;
    const split = digits || pair ? { source, digits, last: values[0] % (digits ? 10 : 1000) } : null;
    return { values, split };
}

// An initial number replaces the tally. A leading "add" starts with the tally.
// Each operand must be a single unambiguous number, even after a long pause.
function parseEnglishAddition(text) {
    const parts = text.trim().toLowerCase().split(/\badd(?:\s+another)?\b/);
    if (parts.length < 2) return null;
    const relative = parts[0] === '';
    const terms = [];
    for (let i = relative ? 1 : 0; i < parts.length; i++) {
        const part = parts[i].trim();
        const number = parseEnglish(i < parts.length - 1 ? part.replace(/,$/, '') : part);
        if (!number || number.split || number.values.length !== 1) return null;
        terms.push(number.values[0]);
    }
    return { relative, terms };
}

// Keep live recognition, the clip model and its parser on the same language.
export const english = {
    locale: 'en-US',
    parse: parseEnglish,
    parseAddition: parseEnglishAddition,
    model: 'https://huggingface.co/Andesprit/vosk-small/resolve/4d38d0a236510fb9877d125f2d79e7e6d8edd4a5/vosk-model-small-en-us-0.15.tar.gz',
    modelHash: 'sha256-NcM53lcto/uKUta4JnwoLfaD83DTap96ZhzUR+FVlNw=',
    modelKey: 'counter.english.v1',
    // Include unsupported words so recognition can reject a phrase instead of forcing a count.
    vocabulary: [...small, ...tens, 'hundred', 'thousand', 'and', 'million', 'point',
        'add', 'another', 'no', 'wait', 'sorry', 'negative', 'minus', 'plus', 'reset', 'clear', 'stop', '[unk]',
        // Common pairs help the recognizer retain a short word like “add”.
        'add another', 'no wait', ...[...small.slice(1), ...tens].map(word => 'add ' + word)],
    // Allow background speech and negations to survive as invalid counts.
    // The pair keeps “one two” from being heard as “one do”.
    get handsFreeVocabulary() {
        return [...this.vocabulary, 'do not add', "don't add", 'never add', 'cancel', 'it is', 'had', 'at ten', 'one two'];
    },
};
