import 'inputs.dart';

final _small = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'
    .split(' ');
final _tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(
  ' ',
);

// Keep the model vocabulary in sync with docs/english.js. Correction words
// and unknown sounds should be available even though they aren't counts.
final englishVocabulary = List<String>.unmodifiable([
  ..._small,
  ..._tens,
  ...'hundred thousand and million point add another no wait sorry'.split(' '),
  ...'negative minus plus reset clear stop [unk]'.split(' '),
  // Common pairs help the recognizer retain a short word like “add”.
  'add another',
  'no wait',
  for (final word in _small.skip(1)) 'add $word',
  for (final word in _tens) 'add $word',
]);

// Allow background speech and negations to survive as invalid counts.
// The pair keeps “one two” from being heard as “one do”.
final handsFreeVocabulary = List<String>.unmodifiable([
  ...englishVocabulary,
  'do not add',
  "don't add",
  'never add',
  'cancel',
  'it is',
  'had',
  'at ten',
  'one two',
]);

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
  if (values.length < 2) return values.length;
  final step = values[1] - values.first;
  if (step != 1 && step != 10) return 1;
  var length = 1;
  while (length < values.length &&
      values[length] == values[length - 1] + step) {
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

ParsedCount? parseEnglish(String text) {
  final source = text.toLowerCase().trim().replaceFirst(
    RegExp(r'(?:\.\.\.|[.!?…])$'),
    '',
  );
  final values = _numbers(source);
  if (values == null) return null;

  // “Nine hundred ninety one thousand” can straddle the thousand boundary.
  // Only a longer run establishes the split. Offer both readings in isolation.
  if (values.contains(991000)) {
    final boundary = RegExp(
      r'\bnine\s+hundred\s+(?:and\s+)?ninety\s+one\s+thousand\b',
    );
    final separate = _numbers(source.replaceFirst(boundary, '990, 1000'));
    if (separate != null && _runLength(separate) > _runLength(values)) {
      if (values.length > 1) return (values: separate, split: null);
      return (
        values: values,
        split: (source: source, digits: false, last: 1000),
      );
    }
  }

  // An isolated "1234" or "99,100" can also be a run with missing spaces.
  final digits =
      RegExp(r'^\d{3,6}$').hasMatch(source) && '123456789'.contains(source);
  final pair =
      RegExp(r'^\d{2,3},[1-9]\d{2}$').hasMatch(source) &&
      _runLength(source.split(',').map(int.parse).toList()) == 2;
  final split = digits || pair
      ? (
          source: source,
          digits: digits,
          last: values.first % (digits ? 10 : 1000),
        )
      : null;
  return (values: values, split: split);
}

// An initial number replaces the tally. A leading "add" starts with the tally.
// Each operand must be a single unambiguous number, even after a long pause.
ParsedAddition? parseEnglishAddition(String text) {
  final parts = text.trim().toLowerCase().split(
    RegExp(r'\badd(?:\s+another)?\b'),
  );
  if (parts.length < 2) return null;
  final relative = parts.first.isEmpty;
  final terms = <int>[];
  for (var i = relative ? 1 : 0; i < parts.length; i++) {
    final part = parts[i].trim();
    final number = parseEnglish(
      i < parts.length - 1 ? part.replaceFirst(RegExp(r',$'), '') : part,
    );
    if (number == null || number.split != null || number.values.length != 1) {
      return null;
    }
    terms.add(number.values.single);
  }
  return (relative: relative, terms: terms);
}
