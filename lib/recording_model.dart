import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

const recordingChannel = MethodChannel('counter/recording');

/// Cleanup is best effort when the activity has already released its channel.
Future<void> releaseRecording(String method, [int? id]) async {
  try {
    await recordingChannel.invokeMethod<void>(method, id);
  } on Exception {
    // A closing activity also stops recording and releases the clip natively.
  }
}

enum _ModelState {
  checking,
  missing,
  installing,
  ready,
  confirm,
  removing,
  error,
}

/// The same opt-in model is managed in Settings and when reviewing a clip.
/// A status check never initiates a download.
class RecordingModel extends StatefulWidget {
  const RecordingModel({super.key, this.onReady});

  final VoidCallback? onReady;

  @override
  State<RecordingModel> createState() => _RecordingModelState();
}

class _RecordingModelState extends State<RecordingModel> {
  _ModelState _state = _ModelState.checking;
  String? _message;
  int _generation = 0;
  bool get _inClip => widget.onReady != null;

  @override
  void initState() {
    super.initState();
    unawaited(_run('status'));
  }

  void _show(_ModelState state, [String? message]) {
    setState(() {
      _state = state;
      _message = message;
    });
  }

  Future<void> _run(String action) async {
    final id = ++_generation;
    final install = action == 'install';
    final remove = action == 'remove';
    _show(
      install
          ? _ModelState.installing
          : remove
          ? _ModelState.removing
          : _ModelState.checking,
    );
    try {
      final result = await recordingChannel.invokeMethod<bool>(action);
      if (!mounted || id != _generation) return;
      if (install && result != true) throw StateError('Model unavailable');
      if (result == true) {
        _show(_ModelState.ready);
        widget.onReady?.call();
      } else {
        _show(_ModelState.missing, remove ? 'Model removed.' : null);
      }
    } catch (_) {
      if (!mounted || id != _generation) return;
      if (install) {
        _show(
          _ModelState.missing,
          'Download failed. Check your connection and free space.',
        );
      } else {
        _show(
          _ModelState.error,
          remove ? 'Could not remove the model.' : 'Could not check the model.',
        );
      }
    }
  }

  Future<void> _cancel() async {
    final id = ++_generation;
    _show(_ModelState.checking);
    await releaseRecording('cancelInstall');
    if (mounted && id == _generation) await _run('status');
  }

  @override
  void dispose() {
    if (_state == _ModelState.installing) {
      unawaited(releaseRecording('cancelInstall'));
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final info = switch (_state) {
      _ModelState.checking => 'Checking this device…',
      _ModelState.missing => 'Download 41 MB from alphacephei.com to read recordings on this phone. Allow 115 MB free for setup.',
      _ModelState.installing => 'Downloading and checking the model…',
      _ModelState.ready =>
        'Ready in Counter’s private storage on this phone. Uses 71 MB.',
      _ModelState.confirm => 'Remove the recording model? Your count and Android voice settings will stay.',
      _ModelState.removing => 'Removing the model…',
      _ModelState.error => 'You can still type a count.',
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          'Vosk Small · English (US)',
          style: Theme.of(context).textTheme.titleSmall,
        ),
        const SizedBox(height: 6),
        Semantics(liveRegion: true, child: Text([?_message, info].join(' '))),
        const SizedBox(height: 8),
        if (_state == _ModelState.missing)
          FilledButton(
            onPressed: () => _run('install'),
            child: Text(_inClip ? 'Download and read' : 'Download model'),
          ),
        if (_state == _ModelState.installing)
          OutlinedButton(
            onPressed: _cancel,
            child: const Text('Cancel download'),
          ),
        if (_state == _ModelState.ready && !_inClip)
          OutlinedButton(
            onPressed: () => _show(_ModelState.confirm),
            child: const Text('Remove model'),
          ),
        if (_state == _ModelState.confirm) ...[
          FilledButton(
            onPressed: () => _show(_ModelState.ready),
            child: const Text('Keep model'),
          ),
          OutlinedButton(
            onPressed: () => _run('remove'),
            child: const Text('Confirm removal'),
          ),
        ],
        if (_state == _ModelState.error)
          OutlinedButton(
            onPressed: () => _run('status'),
            child: const Text('Check model again'),
          ),
      ],
    );
  }
}
