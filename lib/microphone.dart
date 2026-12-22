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
  final _sequence = CountSequence(parseEnglish);
  CountReading? _pending;
  SoundGate _gate = SoundGate();

  int get step => _sequence.step;
  bool get canAdd => read() <= 0x7fffffffffffffff - step;

  void countBy(int value) {
    if (step == value) return;
    _stop();
    _previous = null;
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

  Future<void> toggle() async {
    if (active) {
      stop();
      return;
    }
    if (mode == InputMode.tap) return;
    _gate = SoundGate();
    _previous = null;
    _pending = null;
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
        final reading = _sequence.read(data);
        if (reading == null) {
          _ended('Try an English count from 1 to 999,999.');
        } else if (reading.warning != null) {
          _ended(reading.warning!);
          _pending = reading;
        } else {
          _ended('Heard ${reading.last}.');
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
    _ended(message);
    if (id != null) unawaited(_cancel(id));
  }

  void stop() {
    if (active || _pending != null) {
      _stop();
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

  void confirm(CountReading reading, int value) {
    if (reading != _pending ||
        (value != reading.last && value != reading.alternative))
      return;
    _pending = null;
    status = 'Set to $value.';
    _apply(reading, value);
    notifyListeners();
  }

  void undo() {
    final previous = _previous;
    if (previous == null) return;
    _previous = null;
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
