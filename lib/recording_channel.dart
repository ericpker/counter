import 'dart:async';

import 'package:flutter/services.dart';

const recordingChannel = MethodChannel('counter/recording');

/// Cleanup is best effort when the activity has already released its channel.
Future<void> releaseRecording(String method, [int? id]) async {
  try {
    await recordingChannel.invokeMethod<void>(method, id);
  } on Exception {
    // A closing activity also stops recording and releases the clip natively.
  }
}

/// Recording a clip and streaming share one Android channel. Give every
/// attempt its own ID, even when switching straight from one to the other.
class RecordingSession {
  RecordingSession(void Function(MethodCall) receive) : id = ++_nextId {
    _active = this;
    recordingChannel.setMethodCallHandler((call) async {
      if (_active != this) return;
      final data = call.arguments;
      if ((data is Map ? data['id'] : data) == id) receive(call);
    });
  }

  static int _nextId = 0;
  static RecordingSession? _active;
  final int id;

  void discard() {
    if (_active == this) {
      _active = null;
      recordingChannel.setMethodCallHandler(null);
    }
    unawaited(releaseRecording('discard', id));
  }
}
