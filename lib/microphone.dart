import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import 'english.dart';
import 'inputs.dart';

enum InputMode { tap, sounds, speech }

/// A unique id spans permission, capture and callbacks. Only the current
/// foreground session can affect the tally.
class Microphone extends ChangeNotifier {
  Microphone(this.read, this.write) {
    _channel.setMethodCallHandler(_receive);
  }

  static const _channel = MethodChannel('counter/microphone');
  final int Function() read;
  final ValueChanged<int> write;
  final level = ValueNotifier<double>(0);
  InputMode mode = InputMode.tap;
  String status = '';
  int _next = 0;
  int? _session;
  int? _previous;
  final _sequence = CountSequence(
    parseEnglish,
    parseAddition: parseEnglishAddition,
  );
  String? _transcript;
  String? get transcript => _transcript;
  CountReading? _pending;
  SoundGate _gate = SoundGate();

  int get step => _sequence.step;
  bool get canAdd => read() <= 0x7fffffffffffffff - step;

  void countBy(int value) {
    if (step == value) return;
    _stop(canUndo ? 'Set to ${read()}.' : '');
    _sequence.step = value;
    notifyListeners();
  }

  bool get active => _session != null;
  bool get canUndo => _previous != null;
  CountReading? get pending => _pending;

  void select(InputMode value) {
    if (mode == value) return;
    _stop();
    _sequence.clear();
    _previous = null;
    mode = value;
    notifyListeners();
  }

  Future<void> start(InputMode requested) async {
    // A second touch may change modes before the old control repaints.
    if (active || mode != requested || mode == InputMode.tap) return;
    _gate = SoundGate();
    _previous = null;
    _pending = null;
    _transcript = null;
    final id = ++_next;
    _session = id;
    status = 'Starting…';
    notifyListeners();
    try {
      if (await _channel.invokeMethod<bool>('start', {
            'id': id,
            'mode': mode.name,
          }) ==
          true)
        return;
    } on Exception {
      // Touch counting remains available without the platform channel.
    }
    if (_session == id) {
      _stop('Microphone unavailable. Try again.');
      notifyListeners();
    }
  }

  Future<void> _receive(MethodCall call) async {
    final args = call.arguments;
    if (!active || args is! Map || args['id'] != _session) return;
    final data = args['data'];
    switch (call.method) {
      case 'ready':
        status = 'Listening…';
      case 'levels':
        if (mode != InputMode.sounds || data is! Float64List) return;
        for (final rms in data) {
          if (_gate.accept(rms) && canAdd) write(read() + step);
        }
        if (data.isNotEmpty) level.value = (data.last * 10).clamp(0, 1);
        return;
      case 'speech':
        if (mode != InputMode.speech || data is! String) return;
        _transcript = data;
        final reading = preview(data);
        if (reading == null) {
          _ended('Could not read the whole count. Edit it or try again.');
        } else if (step == 10 ||
            reading.warning != null ||
            reading.calculation != null) {
          _ended(
            reading.warning ??
                reading.calculation ??
                'Check the total before setting it.',
          );
          _pending = reading;
        } else {
          _ended('Set to ${reading.last}.');
          _apply(reading, reading.last);
        }
      case 'end':
        _ended(switch (data) {
          'denied' => 'Allow microphone access in Settings to try again.',
          'interrupted' => 'Listening stopped.',
          'unheard' => 'No number heard. Try again.',
          'no-service' => 'Speech recognition unavailable. Try Sounds or Tap.',
          _ => 'Microphone unavailable. Try again.',
        });
      default:
        return;
    }
    notifyListeners();
  }

  void _ended(String message) {
    _session = null;
    status = message;
    level.value = 0;
  }

  Future<void> _cancel(int id) async {
    try {
      await _channel.invokeMethod<void>('stop', id);
    } on Exception {
      // The activity independently stops recording on loss of focus.
    }
  }

  void _stop([String message = '']) {
    final id = _session;
    _pending = null;
    _transcript = null;
    _ended(message);
    if (id != null) unawaited(_cancel(id));
  }

  void stop() {
    if (active || _transcript != null) {
      _stop(canUndo ? 'Set to ${read()}.' : '');
      notifyListeners();
    }
  }

  void manualChange() {
    if (mode != InputMode.speech) return;
    _stop();
    _previous = null;
    _sequence.clear();
    notifyListeners();
  }

  void _apply(CountReading reading, int value) {
    _sequence.accept(reading, value);
    if (value == read()) return;
    _previous = read();
    write(value);
  }

  CountReading? preview(String text) => _sequence.read(text, read());

  // Re-evaluate a dialog's edited text against the current tally. A stale
  // relative addition must never silently use a different starting total.
  bool applyEdit(String text, int value, int base) {
    if (active || mode != InputMode.speech || base != read()) return false;
    final reading = preview(text);
    if (reading == null ||
        (value != reading.last && value != reading.alternative))
      return false;
    _pending = null;
    _transcript = null;
    _commit(reading, value);
    return true;
  }

  void confirm(CountReading reading, int value) {
    if (reading != _pending ||
        (value != reading.last && value != reading.alternative))
      return;
    _pending = null;
    _transcript = null;
    _commit(reading, value);
  }

  void _commit(CountReading reading, int value) {
    status = 'Set to $value.';
    _apply(reading, value);
    notifyListeners();
  }

  void undo() {
    final previous = _previous;
    if (previous == null) return;
    _previous = null;
    _transcript = null;
    _sequence.clear();
    status = '';
    write(previous);
    notifyListeners();
  }

  @override
  void dispose() {
    _stop();
    _channel.setMethodCallHandler(null);
    level.dispose();
    super.dispose();
  }
}
