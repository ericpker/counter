import 'package:material_ui/material_ui.dart';

import 'count_editor.dart';
import 'hands_free.dart';
import 'microphone.dart';
import 'recording_model.dart';

class HandsFreeDialog extends StatefulWidget {
  const HandsFreeDialog({super.key, required this.mic});
  final Microphone mic;

  @override
  State<HandsFreeDialog> createState() => _HandsFreeDialogState();
}

class _HandsFreeDialogState extends State<HandsFreeDialog> {
  late final _stream = HandsFree(widget.mic.preview);

  @override
  void dispose() {
    _stream.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => PopScope<void>(
    onPopInvokedWithResult: (popped, _) {
      if (popped) _stream.cancel();
    },
    child: ListenableBuilder(
      listenable: _stream,
      builder: (context, _) {
        final stage = _stream.stage;
        final action = switch (stage) {
          HandsFreeStage.ready => FilledButton(
            key: ValueKey(stage),
            style: FilledButton.styleFrom(enableFeedback: false),
            onPressed: _stream.start,
            child: const Text('Start'),
          ),
          // Keep the exact space even when the actions wrap. A second tap
          // on Stop must never land on Cancel or a review action.
          HandsFreeStage.listening ||
          HandsFreeStage.stopping ||
          HandsFreeStage.review => Visibility(
            visible: stage == HandsFreeStage.listening,
            maintainState: true,
            maintainAnimation: true,
            maintainSize: true,
            child: FilledButton(
              key: ValueKey(stage),
              style: FilledButton.styleFrom(enableFeedback: false),
              onPressed: stage == HandsFreeStage.listening
                  ? _stream.stop
                  : null,
              child: const Text('Stop'),
            ),
          ),
          _ => null,
        };
        return CountDialog(
          // Growth must move the top edge, keeping Stop under the same finger.
          alignment: Alignment.bottomCenter,
          title: 'Hands-free',
          action: action,
          content: SizedBox(
            width: 360,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (_stream.message case final message?)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: Semantics(liveRegion: true, child: Text(message)),
                  ),
                switch (stage) {
                  HandsFreeStage.setup => RecordingModel(
                    onReady: _stream.modelReady,
                  ),
                  HandsFreeStage.ready => Text(
                    'Say “add ten” to add to ${widget.mic.read()}. A number on its own starts a new count.\n\nKeep Counter open. The screen stays on while listening for up to ${HandsFree.limit.inMinutes} minutes. Audio stays on this phone and isn’t saved. Stop to review.',
                  ),
                  HandsFreeStage.starting => const Text(
                    'Preparing microphone and English model…',
                  ),
                  HandsFreeStage.listening => _Preview(
                    stream: _stream,
                    total: widget.mic.read(),
                  ),
                  HandsFreeStage.stopping => const Text(
                    'Checking the last words…',
                  ),
                  HandsFreeStage.review => CountEditor(
                    mic: widget.mic,
                    original: _stream.text,
                  ),
                },
              ],
            ),
          ),
        );
      },
    ),
  );
}

class _Preview extends StatelessWidget {
  const _Preview({required this.stream, required this.total});
  final HandsFree stream;
  final int total;

  String _recent(String words) {
    if (words.length <= 60) return words;
    final tail = words.substring(words.length - 60);
    return '… ${tail.substring(tail.indexOf(' ') + 1)}';
  }

  @override
  Widget build(BuildContext context) {
    final time =
        '${stream.seconds ~/ 60}:${(stream.seconds % 60).toString().padLeft(2, '0')}';
    final reading = stream.preview;
    final theme = Theme.of(context);
    return ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 228),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Listening  $time / ${HandsFree.limit.inMinutes}:00',
            style: theme.textTheme.titleMedium,
          ),
          const SizedBox(height: 12),
          if (reading != null) ...[
            Semantics(
              liveRegion: true,
              child: Text(
                'Preview ${reading.last}',
                style: theme.textTheme.headlineMedium,
              ),
            ),
            if (reading.warning case final warning?) Text(warning),
          ] else if (stream.text.isEmpty)
            const Text('Say “add ten” or count aloud.')
          else
            const Text('Keep going or edit the words after Stop.'),
          if (stream.text.isNotEmpty) Text('Heard “${_recent(stream.text)}”'),
          if (stream.partial.isNotEmpty)
            Text(
              'Hearing “${_recent(stream.partial)}”…',
              style: const TextStyle(fontStyle: FontStyle.italic),
            ),
          const SizedBox(height: 12),
          Text('Your total stays at $total until you confirm.'),
        ],
      ),
    );
  }
}
