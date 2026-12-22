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

const _maxSpokenCount = 999999;
bool _isSpokenCount(int value) => value >= 1 && value <= _maxSpokenCount;

/// A split is a second reading of a single number as a run.
typedef CountSplit = ({String source, bool digits, int last});
typedef ParsedCount = ({List<int> values, CountSplit? split});

String _splitWarning(CountSplit split) {
  final kind = split.digits ? 'digits' : 'counts';
  return 'Is ${split.source} one number? As separate $kind it ends at ${split.last}.';
}

String _sequenceWarning(
  int previous,
  int heard,
  int last,
  int? alternative,
  int step,
) {
  final unit = step == 10 ? 'tens' : 'ones';
  final message =
      'After $previous, expected ${previous + step} but got $heard. Last number was $last.';
  return alternative == null
      ? message
      : '$message Counting by $unit would give $alternative.';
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
  CountSequence(this._parse);

  final ParsedCount? Function(String text) _parse;
  int _step = 1;
  int? _last;
  bool _running = false;

  int get step => _step;

  set step(int value) {
    if (value != 1 && value != 10) {
      throw ArgumentError.value(value, 'step', 'Choose 1 or 10.');
    }
    if (value != _step) clear();
    _step = value;
  }

  void clear() {
    _last = null;
    _running = false;
  }

  void accept(CountReading reading, int value) {
    _running =
        reading.size > 1 ||
        value == reading.alternative ||
        (_last != null && value == _last! + step);
    _last = value;
  }

  CountReading? read(String text) {
    final parsed = _parse(text);
    if (parsed == null) return null;
    final (:values, :split) = parsed;
    if (values.isEmpty || !values.every(_isSpokenCount)) return null;
    if (split != null && (values.length != 1 || !_isSpokenCount(split.last))) {
      return null;
    }
    final last = values.last;
    if (split != null && !(_running && last == _last! + step)) {
      return CountReading(
        last,
        1,
        alternative: split.last,
        warning: _splitWarning(split),
      );
    }
    final before = _running ? _last! : values.first - step;
    for (var i = 0; i < values.length; i++) {
      final previous = before + i * step;
      if (values[i] == previous + step) continue;
      final projected = before + values.length * step;
      final alternative = projected != last && projected <= _maxSpokenCount
          ? projected
          : null;
      return CountReading(
        last,
        values.length,
        warning: _sequenceWarning(previous, values[i], last, alternative, step),
        alternative: alternative,
      );
    }
    return CountReading(last, values.length);
  }
}
