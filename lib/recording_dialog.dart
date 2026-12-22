import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import 'count_editor.dart';
import 'english.dart';
import 'microphone.dart';
import 'recording_model.dart';

enum _Stage { starting, recording, stopping, ready, reading, review, failed }

/// The platform retains a single in-memory clip until this dialog closes or
/// the user records again. No audio needs to travel over the Flutter channel.
class RecordingDialog extends StatefulWidget {
  const RecordingDialog({super.key, required this.mic});
  final Microphone mic;

  @override
  State<RecordingDialog> createState() => _RecordingDialogState();
}

class _RecordingDialogState extends State<RecordingDialog> {
  static int _nextId = 0;
  int? _id;
  Timer? _ticker;
  _Stage _stage = _Stage.starting;
  int _seconds = 0;
  bool _playing = false;
  String? _message;
  String? _original;

  @override
  void initState() {
    super.initState();
    recordingChannel.setMethodCallHandler(_event);
    unawaited(_start());
  }

  void _discard() {
    _ticker?.cancel();
    final id = _id;
    _id = null;
    if (id != null) unawaited(releaseRecording('discard', id));
  }

  @override
  void dispose() {
    _discard();
    recordingChannel.setMethodCallHandler(null);
    super.dispose();
  }

  Future<void> _start() async {
    _discard();
    final id = _id = ++_nextId;
    setState(() {
      _stage = _Stage.starting;
      _playing = false;
      _original = _message = null;
      _seconds = 0;
    });
    try {
      if (await recordingChannel.invokeMethod<bool>('start', id) == true)
        return;
    } on Exception {
      // A missing channel still leaves manual input available.
    }
    if (id == _id && _stage == _Stage.starting) _fail('unavailable');
  }

  void _fail(Object? reason) {
    _discard();
    setState(() {
      _stage = _Stage.failed;
      _message = switch (reason) {
        'denied' => 'Allow microphone access in Settings to record.',
        'interrupted' => 'Recording interrupted. Try again.',
        _ => 'Cannot record right now. Try again or type a count.',
      };
    });
  }

  Future<void> _event(MethodCall call) async {
    final data = call.arguments;
    final id = _id;
    if (id == null || (data is Map ? data['id'] : data) != id) return;
    switch (call.method) {
      case 'ready':
        if (_stage != _Stage.starting) return;
        setState(() => _stage = _Stage.recording);
        _ticker = Timer.periodic(const Duration(seconds: 1), (timer) {
          setState(() => _seconds = timer.tick.clamp(0, 90));
        });
      case 'recorded':
        if (data is! Map || data['ms'] is! int || !_capturing) return;
        _ticker?.cancel();
        setState(() {
          _seconds = ((data['ms'] as int) / 1000).round();
          _stage = _Stage.ready;
        });
      case 'end':
        if (_capturing && data is Map) _fail(data['reason']);
      case 'played':
        setState(() => _playing = false);
    }
  }

  bool get _capturing =>
      _stage == _Stage.starting ||
      _stage == _Stage.recording ||
      _stage == _Stage.stopping;

  Future<void> _finish() async {
    if (_stage != _Stage.recording) return;
    final id = _id;
    _ticker?.cancel();
    setState(() => _stage = _Stage.stopping);
    try {
      await recordingChannel.invokeMethod<void>('finish', id);
    } on Exception {
      if (id == _id && _stage == _Stage.stopping) _fail('unavailable');
    }
  }

  Future<void> _play() async {
    final id = _id;
    if (id == null) return;
    if (_playing) {
      setState(() => _playing = false);
      await releaseRecording('pause', id);
      return;
    }
    setState(() => _playing = true);
    try {
      if (await recordingChannel.invokeMethod<bool>('play', id) == true) return;
    } on Exception {
      // This does not invalidate the transcript.
    }
    if (_id == id) {
      setState(() {
        _playing = false;
        _message = 'Could not play this recording.';
      });
    }
  }

  Future<void> _read() async {
    final id = _id;
    if (_stage != _Stage.ready || id == null) return;
    setState(() => _stage = _Stage.reading);
    String? text;
    try {
      text = await recordingChannel.invokeMethod<String>('read', {
        'id': id,
        'vocabulary': englishVocabulary,
      });
    } on Exception {
      // Manual entry and replay still work if local recognition fails.
    }
    if (_id != id) return;
    setState(() {
      _stage = _Stage.review;
      _original = text;
      _message = text == null
          ? 'Could not read this clip. Play it and enter the count or retry.'
          : null;
    });
  }

  @override
  Widget build(BuildContext context) {
    final length =
        '${_seconds ~/ 60}:${(_seconds % 60).toString().padLeft(2, '0')}';
    final status = switch (_stage) {
      _Stage.starting => 'Waiting for microphone…',
      _Stage.recording => 'Recording  $length / 1:30',
      _Stage.stopping => 'Finishing recording…',
      _Stage.reading => 'Reading $length of audio on this phone…',
      _Stage.ready || _Stage.review =>
        'Recorded $length · Recognition can miss words. Check playback.',
      _Stage.failed => null,
    };
    return PopScope<void>(
      onPopInvokedWithResult: (popped, _) {
        if (popped) _discard();
      },
      child: AlertDialog(
        scrollable: true,
        title: const Text('Audio count'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (status != null)
              Text(status, style: Theme.of(context).textTheme.titleMedium),
            if (_message != null)
              Semantics(liveRegion: true, child: Text(_message!)),
            if (_capturing) ...[
              const SizedBox(height: 10),
              const Text(
                'Pause as needed. Audio stays on this phone until you close this window.',
              ),
              const SizedBox(height: 12),
              FilledButton(
                style: FilledButton.styleFrom(enableFeedback: false),
                onPressed: _stage == _Stage.recording ? _finish : null,
                child: const Text('Stop'),
              ),
            ] else ...[
              const SizedBox(height: 10),
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                children: [
                  if (_stage != _Stage.failed)
                    OutlinedButton.icon(
                      onPressed: _play,
                      icon: Icon(_playing ? Icons.stop : Icons.play_arrow),
                      label: Text(_playing ? 'Stop playback' : 'Play'),
                    ),
                  TextButton(
                    onPressed: _start,
                    child: const Text('Record again'),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              if (_stage == _Stage.ready) ...[
                RecordingModel(onReady: _read),
                TextButton(
                  onPressed: () => setState(() => _stage = _Stage.review),
                  child: const Text('Type instead'),
                ),
              ],
              if (_stage == _Stage.review) ...[
                if (_original == null && _message != null)
                  TextButton(
                    onPressed: () => setState(() {
                      _message = null;
                      _stage = _Stage.ready;
                    }),
                    child: const Text('Retry reading'),
                  ),
                CountEditor(mic: widget.mic, original: _original),
              ],
            ],
          ],
        ),
        actions: [
          TextButton(
            style: TextButton.styleFrom(enableFeedback: false),
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
        ],
      ),
    );
  }
}
