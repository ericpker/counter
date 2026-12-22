import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import 'recording_model.dart';

class SpeechSettings extends StatefulWidget {
  const SpeechSettings({super.key});

  @override
  State<SpeechSettings> createState() => _SpeechSettingsState();
}

class _SpeechSettingsState extends State<SpeechSettings> {
  static const _channel = MethodChannel('counter/speech-settings');
  final _status = GlobalKey();
  String? _state;

  @override
  void initState() {
    super.initState();
    unawaited(_run('check'));
  }

  Future<void> _run(String method) async {
    if (method != 'check' && _state == null) return;
    if (method == 'download' && _state != 'available') return;
    if (_state != null) setState(() => _state = null);
    String? result;
    try {
      result = await _channel.invokeMethod<String>(method);
    } on Exception {
      // A device may support recognition without exposing model management.
    }
    if (!mounted) return;
    setState(() => _state = result ?? 'manual');
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final target = _status.currentContext;
      if (target != null) {
        unawaited(
          Scrollable.ensureVisible(
            target,
            alignmentPolicy: ScrollPositionAlignmentPolicy.keepVisibleAtStart,
          ),
        );
      }
    });
  }

  Future<void> _release() async {
    try {
      await _channel.invokeMethod<void>('close');
    } on Exception {
      // The platform channel may have already closed with the activity.
    }
  }

  @override
  void dispose() {
    unawaited(_release());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final message = switch (_state) {
      null => 'Checking Android speech support…',
      'installed' => 'Offline English is installed.',
      'pending' => 'The offline English download is pending.',
      'available' => 'Offline English is available to download. Android sets the size and may ask for approval.',
      'requested' => 'Download requested. Check again in a moment.',
      'failed' => 'Android could not start the download. Check voice settings.',
      'system' =>
        'Use Android voice settings to check offline languages on this device.',
      'unavailable' => 'No Android speech service found. Check voice settings.',
      'opened' => 'Check again after changing Android voice settings.',
      'manual' => 'Open Android Settings and search for “voice input” or “offline speech recognition”.',
      _ => 'Android did not report the download status. Try voice settings.',
    };
    return AlertDialog(
      scrollable: true,
      title: const Text('Speech settings'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Quick phrase · English (US)',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 8),
          Semantics(key: _status, liveRegion: true, child: Text(message)),
          if (_state == 'available') ...[
            const SizedBox(height: 8),
            FilledButton(
              onPressed: () => _run('download'),
              child: const Text('Request download'),
            ),
          ],
          const SizedBox(height: 16),
          const Text(
            'Android’s speech service stores and manages language files. Counter prefers offline recognition. The service may still send audio online.',
          ),
          const SizedBox(height: 12),
          OutlinedButton(
            onPressed: _state == null ? null : () => _run('open'),
            child: const Text('Android voice settings'),
          ),
          const Divider(height: 32),
          Text(
            'Hands-free and Record',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const Text(
            'Both use the same local model. Audio stays on this phone.',
          ),
          const SizedBox(height: 12),
          const RecordingModel(),
        ],
      ),
      actions: [
        TextButton(
          onPressed: _state == null ? null : () => _run('check'),
          child: const Text('Check again'),
        ),
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Close'),
        ),
      ],
    );
  }
}
