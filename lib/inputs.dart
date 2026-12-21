// Both clients use the same 10 ms RMS frames and examples in test/inputs.json.
class SoundGate {
  int _quiet = 0;
  int _since = 13;
  bool _armed = true;

  bool accept(double rms) {
    _since++;
    _quiet = rms < 0.016 ? _quiet + 1 : 0;
    if (_quiet >= 6) _armed = true;
    if (!_armed || rms < 0.035) return false;
    _armed = false;
    if (_since < 13) return false;
    _since = 0;
    return true;
  }
}

final _small = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'
    .split(' ');
final _tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(
  ' ',
);

// Match whole, final results only. Noise, commands and zero cannot reset a tally.
int? spokenTotal(String text) {
  final words = text
      .toLowerCase()
      .trim()
      .replaceFirst(RegExp(r'[.!?]$'), '')
      .replaceAllMapped(RegExp('([a-z])-([a-z])'), (m) => '${m[1]} ${m[2]}')
      .split(RegExp(r'[\s,]+'));
  int? last;
  var combine = false;
  for (final word in words) {
    final ten = _tens.indexOf(word);
    final unit = _small.indexOf(word);
    if (ten >= 0) {
      last = (ten + 2) * 10;
    } else if (unit > 0) {
      last = combine && unit < 10 ? last! + unit : unit;
    } else if (RegExp(r'^[1-9]\d?$').hasMatch(word)) {
      last = int.parse(word);
    } else if (word.length >= 3 && '123456789'.contains(word)) {
      // Some engines transcribe “one two three four” as a single 1234.
      last = int.parse(word[word.length - 1]);
    } else {
      return null;
    }
    combine = ten >= 0;
  }
  return last;
}
