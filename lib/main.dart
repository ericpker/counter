import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'controls.dart';
import 'microphone.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  final storage = SharedPreferencesAsync();
  runApp(
    CounterApp(
      load: () async => await storage.getInt('count') ?? 0,
      save: (value) => storage.setInt('count', value),
    ),
  );
}

class CounterApp extends StatelessWidget {
  const CounterApp({super.key, required this.load, required this.save});
  final Future<int> Function() load;
  final Future<void> Function(int) save;

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Counter',
    debugShowCheckedModeBanner: false,
    theme: counterTheme(Brightness.light),
    darkTheme: counterTheme(Brightness.dark),
    home: _Counter(load: load, save: save),
  );
}

class _Counter extends StatefulWidget {
  const _Counter({required this.load, required this.save});
  final Future<int> Function() load;
  final Future<void> Function(int) save;

  @override
  State<_Counter> createState() => _CounterState();
}

class _CounterState extends State<_Counter> {
  static const _volume = MethodChannel('counter/volume');
  late final Microphone _mic;
  int? _count;
  bool _loadingFailed = false;
  bool _saving = false;
  bool _unsaved = false;
  bool _confirming = false;
  bool _enabled = false;
  bool _switching = false;

  @override
  void initState() {
    super.initState();
    _mic = Microphone(() => _count!, (n) => _change(n, fromMic: true));
    _volume.setMethodCallHandler(_receive);
    unawaited(_load());
  }

  @override
  void dispose() {
    _mic.dispose();
    _volume.setMethodCallHandler(null);
    super.dispose();
  }

  Future<void> _load() async {
    if (_loadingFailed) setState(() => _loadingFailed = false);
    try {
      final value = await widget.load();
      if (mounted) setState(() => _count = value < 0 ? 0 : value);
    } catch (_) {
      // Never overwrite a previous total with zero after a failed read.
      if (mounted) setState(() => _loadingFailed = true);
    }
  }

  // Save in order and coalesce taps that arrive during a write.
  Future<void> _save() async {
    if (_saving) return;
    _saving = true;
    try {
      int value;
      do {
        value = _count!;
        await widget.save(value);
      } while (mounted && value != _count);
      if (mounted && _unsaved) setState(() => _unsaved = false);
    } catch (_) {
      if (mounted) setState(() => _unsaved = true);
    } finally {
      _saving = false;
    }
  }

  void _change(int value, {bool fromMic = false}) {
    if (value < 0 || value == _count || _confirming) return;
    if (!fromMic) _mic.manualChange();
    setState(() => _count = value);
    if (!_mic.active && !fromMic) unawaited(HapticFeedback.selectionClick());
    unawaited(_save());
  }

  void _adjust(int direction) {
    if (direction == 1 && !_mic.canAdd) return;
    final next = _count! + _mic.step * direction;
    _change(next < 0 ? 0 : next);
  }

  Future<void> _receive(MethodCall call) async {
    if (call.method == 'disarmed') {
      setState(() {
        _enabled = false;
        _switching = false;
      });
    } else if (call.method == 'adjust' && _enabled && _count != null) {
      // The side keys must not change the tally behind a dialog.
      if (ModalRoute.isCurrentOf(context) != true) return;
      final direction = call.arguments;
      if (direction is int && (direction == 1 || direction == -1))
        _adjust(direction);
    }
  }

  Future<void> _toggle(bool value) async {
    if (_switching) return;
    setState(() => _switching = true);
    bool accepted;
    try {
      accepted = await _volume.invokeMethod<bool>('setEnabled', value) ?? false;
    } on Exception {
      accepted = false;
    }
    if (!mounted || !_switching) return;
    setState(() {
      _enabled = accepted;
      _switching = false;
    });
    if (value && !accepted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'Volume buttons unavailable. You can still tap to count.',
          ),
        ),
      );
    }
  }

  Future<void> _reset() async {
    if (_confirming || _count == 0) return;
    _mic.stop();
    _confirming = true;
    final reset = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Reset count?'),
        content: Text('Your total of $_count will go back to zero.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Reset'),
          ),
        ],
      ),
    );
    _confirming = false;
    if (mounted && reset == true) _change(0);
  }

  @override
  Widget build(BuildContext context) {
    if (_count == null) {
      return Scaffold(
        body: Center(
          child: _loadingFailed
              ? RetryNotice(
                  message: 'Could not load your count.',
                  onRetry: _load,
                )
              : const CircularProgressIndicator(),
        ),
      );
    }
    return Scaffold(
      body: SafeArea(
        child: ListenableBuilder(
          listenable: _mic,
          builder: (_, _) => CounterControls(
            mic: _mic,
            count: _count!,
            onAdd: _mic.canAdd ? () => _adjust(1) : null,
            onSubtract: _count == 0 ? null : () => _adjust(-1),
            onReset: _count == 0 ? null : _reset,
            onRetry: _unsaved ? _save : null,
            volume: _enabled,
            onToggle: _switching ? null : _toggle,
          ),
        ),
      ),
    );
  }
}
