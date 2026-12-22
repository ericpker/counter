import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import 'english.dart';
import 'inputs.dart';
import 'recording_channel.dart';

enum HandsFreeStage { setup, ready, starting, listening, stopping, review }

/// One foreground session. Partial guesses are replaced, never counted.
/// Reparse the complete finalized text so a pause can split “add” from “ten”.
class HandsFree extends ChangeNotifier {
  HandsFree(this._parse);

  final CountReading? Function(String) _parse;
  static const limit = Duration(minutes: 15);
  RecordingSession? _session;
  Timer? _timer;

  HandsFreeStage _stage = HandsFreeStage.setup;
  HandsFreeStage get stage => _stage;
  String _text = '';
  String get text => _text;
  String _partial = '';
  String get partial => _partial;
  CountReading? _preview;
  CountReading? get preview => _preview;
  String? _message;
  String? get message => _message;
  int _seconds = 0;
  int get seconds => _seconds;

  void modelReady() {
    if (_stage != HandsFreeStage.setup) return;
    _stage = HandsFreeStage.ready;
    _message = null;
    notifyListeners();
  }

  Future<void> start() async {
    if (_stage != HandsFreeStage.ready) return;
    final session = _session = RecordingSession(_event);
    _stage = HandsFreeStage.starting;
    _message = null;
    _seconds = 0;
    _timer = Timer(const Duration(seconds: 45), () => _end('timeout'));
    notifyListeners();
    try {
      if (await recordingChannel.invokeMethod<bool>('startStream', {
            'id': session.id,
            'vocabulary': handsFreeVocabulary,
          }) ==
          true)
        return;
    } on Exception {
      // A missing channel still leaves the other input methods available.
    }
    if (_session == session && _stage == HandsFreeStage.starting) {
      _end('unavailable');
    }
  }

  void _event(MethodCall call) {
    final data = call.arguments;
    switch (call.method) {
      case 'ready':
        if (_stage != HandsFreeStage.starting) return;
        _timer?.cancel();
        _stage = HandsFreeStage.listening;
        _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
          _seconds = timer.tick;
          if (_seconds >= limit.inSeconds) {
            unawaited(stop());
          } else {
            notifyListeners();
          }
        });
        notifyListeners();
      case 'partial':
      case 'segment':
        if (_stage != HandsFreeStage.listening &&
            _stage != HandsFreeStage.stopping)
          return;
        if (data is! Map || data['text'] is! String) return;
        final words = (data['text'] as String).trim();
        if (call.method == 'partial') {
          _partial = words;
        } else {
          _partial = '';
          if (words.isNotEmpty) {
            _text = _text.isEmpty ? words : '$_text $words';
            _preview = _parse(_text);
          }
        }
        notifyListeners();
      case 'finished':
        if (_stage == HandsFreeStage.listening ||
            _stage == HandsFreeStage.stopping)
          _end(null);
      case 'end':
        if (data is Map) _end(data['reason'] ?? 'unavailable');
    }
  }

  Future<void> stop() async {
    final session = _session;
    if (_stage != HandsFreeStage.listening || session == null) return;
    _timer?.cancel();
    _stage = HandsFreeStage.stopping;
    // Keep accepting final words until the native reader finishes its queue.
    _timer = Timer(const Duration(seconds: 15), () => _end('timeout'));
    notifyListeners();
    try {
      await recordingChannel.invokeMethod<void>('finish', session.id);
    } on Exception {
      if (_session == session) _end('unavailable');
    }
  }

  void _end(Object? error) {
    cancel();
    _partial = '';
    _message = switch (error) {
      null => null,
      'denied' => 'Allow microphone access in Settings to try again.',
      'missing' => 'The speech model is missing.',
      'interrupted' => 'Listening interrupted.',
      'overloaded' => 'Recognition could not keep up.',
      'timeout' => 'Listening timed out.',
      _ => 'Hands-free unavailable. Try again or type a count.',
    };
    // Only startup failures offer retry. Once Stop has appeared, replacing
    // it with Start could reopen the mic as the user reaches for Stop.
    if (_stage == HandsFreeStage.listening ||
        _stage == HandsFreeStage.stopping) {
      _stage = HandsFreeStage.review;
      if (error != null)
        _message = '$_message The transcript may be incomplete.';
    } else {
      _stage = error == 'missing' ? HandsFreeStage.setup : HandsFreeStage.ready;
    }
    notifyListeners();
  }

  void cancel() {
    _timer?.cancel();
    _session?.discard();
    _session = null;
  }

  @override
  void dispose() {
    cancel();
    super.dispose();
  }
}
