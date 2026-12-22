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
export const countWords = [...small, ...tens];

// Match whole, final results only. Noise, commands and zero cannot reset a tally.
export function spokenTotal(text) {
    const words = text.toLowerCase().trim().replace(/[.!?]$/, '')
        .replace(/([a-z])-([a-z])/g, '$1 $2').split(/[\s,]+/);
    let last = null;
    let combine = false;
    for (const word of words) {
        const ten = tens.indexOf(word);
        const unit = small.indexOf(word);
        if (ten >= 0) last = (ten + 2) * 10;
        else if (unit > 0) last = combine && unit < 10 ? last + unit : unit;
        else if (/^[1-9]\d?$/.test(word)) last = Number(word);
        // Some engines transcribe “one two three four” as a single 1234.
        else if (word.length >= 3 && '123456789'.includes(word)) last = Number(word.at(-1));
        else return null;
        combine = ten >= 0;
    }
    return last;
}
