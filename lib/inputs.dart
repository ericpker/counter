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

// One group of up to three digits on either side of "thousand".
// Leave the next multiplier intact in "one hundred one hundred one".
(int, int) _group(List<String> words, int start, {int thousands = 0}) {
  var i = start;
  String at(int offset) => i + offset < words.length ? words[i + offset] : '';
  int unit() {
    final value = _small.indexOf(at(0));
    return value > 0 && value < 10 ? value : 0;
  }

  // Only a tail looks ahead. Preserve the second "twenty one" in
  // "twenty one thousand twenty one thousand one".
  bool repeatsPrefix() {
    if (thousands == 0) return false;
    final (head, end) = _group(words, i);
    return head == thousands && end < words.length && words[end] == 'thousand';
  }

  bool startsNext() =>
      at(1) == 'hundred' || (thousands > 0 && at(1) == 'thousand');
  if (repeatsPrefix()) return (0, i);
  var value = 0;
  if (unit() > 0 &&
      at(1) == 'hundred' &&
      !(thousands > 0 && at(2) == 'thousand')) {
    value = unit() * 100;
    i += 2;
    if (repeatsPrefix()) return (value, i);
  }
  final rest = i;
  if (value > 0 && at(0) == 'and') i++;
  final ten = _tens.indexOf(at(0));
  final low = _small.indexOf(at(0));
  if (startsNext() || (ten < 0 && low < 1)) return (value, rest);
  i++;
  if (ten < 0) return (value + low, i);
  value += (ten + 2) * 10;
  if (unit() > 0 && !startsNext()) {
    value += unit();
    i++;
  }
  return (value, i);
}

final _literal = RegExp(r'^[1-9]\d{0,5}$');

int _runLength(List<int> values) {
  var length = 1;
  while (length < values.length && values[length] == values[length - 1] + 1) {
    length++;
  }
  return length;
}

List<int>? _numbers(String text) {
  final values = <int>[];
  final source = text
      .replaceAllMapped(
        RegExp(r'(^|\s)([1-9]\d{0,2}),(\d{3})(?=,?(?:\s|$))'),
        (m) => '${m[1]}${m[2]}${m[3]}',
      )
      .replaceAllMapped(RegExp('([a-z])-([a-z])'), (m) => '${m[1]} ${m[2]}');
  for (final phrase in source.split(',')) {
    final words = phrase.trim().split(RegExp(r'\s+'));
    var i = 0;
    while (i < words.length) {
      if (_literal.hasMatch(words[i])) {
        values.add(int.parse(words[i++]));
        continue;
      }
      final (head, end) = _group(words, i);
      if (head == 0) return null;
      i = end;
      if (i == words.length || words[i] != 'thousand') {
        values.add(head);
        continue;
      }
      i++;
      final and = i < words.length && words[i] == 'and';
      final (tail, next) = _group(words, and ? i + 1 : i, thousands: head);
      if (and && tail == 0) return null;
      values.add(head * 1000 + tail);
      i = next;
    }
  }
  // Dictation can drop just one space in a list like "98, 99,100".
  // Keep explicit spaces between grouped numbers such as "1,234 235".
  if (text != source && values.length > 1) {
    final parts = text.split(RegExp(r',\s*'));
    if (parts.every(_literal.hasMatch)) {
      final separate = parts.map(int.parse).toList();
      if (_runLength(separate) > _runLength(values)) return separate;
    }
  }
  return values;
}

class CountReading {
  const CountReading(this.last, this.size, {this.warning, this.alternative});
  final int last;
  final int size;
  final String? warning;
  final int? alternative;
}

// Only confirmed results can establish continuity between short recordings.
class CountSequence {
  int? _last;
  bool _running = false;

  void clear() {
    _last = null;
    _running = false;
  }

  void accept(CountReading reading, int value) {
    _running =
        reading.size > 1 ||
        value == reading.alternative ||
        (_last != null && value == _last! + 1);
    _last = value;
  }

  CountReading? read(String text) {
    final source = text.toLowerCase().trim().replaceFirst(
      RegExp(r'(?:\.\.\.|[.!?…])$'),
      '',
    );
    final values = _numbers(source);
    if (values == null) return null;
    final last = values.last;
    // An isolated "1234" or "99,100" can also be a run with missing spaces.
    final digits =
        RegExp(r'^\d{3,6}$').hasMatch(source) && '123456789'.contains(source);
    final pair =
        RegExp(r'^\d{2,3},[1-9]\d{2}$').hasMatch(source) &&
        _runLength(source.split(',').map(int.parse).toList()) == 2;
    if ((digits || pair) && !(_running && last == _last! + 1)) {
      final alternative = last % (digits ? 10 : 1000);
      final kind = digits ? 'digits' : 'counts';
      return CountReading(
        last,
        1,
        alternative: alternative,
        warning:
            'Is $source one number? As separate $kind it ends at $alternative.',
      );
    }
    final before = _running ? _last! : values.first - 1;
    for (var i = 0; i < values.length; i++) {
      final previous = before + i;
      if (values[i] == previous + 1) continue;
      final projected = before + values.length;
      var warning =
          'After $previous, expected ${previous + 1} but got ${values[i]}. Last number was $last.';
      final suggest = projected != last && projected <= 999999;
      if (suggest) warning += ' Counting by ones would give $projected.';
      return CountReading(
        last,
        values.length,
        warning: warning,
        alternative: suggest ? projected : null,
      );
    }
    return CountReading(last, values.length);
  }
}
