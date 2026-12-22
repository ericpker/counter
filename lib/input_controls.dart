import 'dart:async';

import 'package:material_ui/material_ui.dart';

import 'count_editor.dart';
import 'hands_free_dialog.dart';
import 'microphone.dart';
import 'recording_dialog.dart';
import 'speech_settings.dart';

class InputControls extends StatefulWidget {
  const InputControls({super.key, required this.mic});
  final Microphone mic;

  @override
  State<InputControls> createState() => _InputControlsState();
}

class _InputControlsState extends State<InputControls> {
  Microphone get mic => widget.mic;
  final _listen = GlobalKey();
  (InputMode, String, Size)? _layout;

  void _edit([String? original]) {
    if (mic.active) mic.stop();
    showDialog<void>(
      context: context,
      builder: (_) => CountDialog(
        title: original == null ? 'Type a count' : 'Check the count',
        content: CountEditor(mic: mic, original: original),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    // Expanding the instructions or status must leave Stop in reach. Never
    // scroll on every count, so the user can still reach the other controls.
    final layout = (mic.mode, mic.status, MediaQuery.sizeOf(context));
    if (layout != _layout && mic.mode != InputMode.tap) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final button = _listen.currentContext;
        if (button != null) {
          unawaited(
            Scrollable.ensureVisible(
              button,
              alignmentPolicy: ScrollPositionAlignmentPolicy.keepVisibleAtEnd,
            ),
          );
        }
      });
    }
    _layout = layout;
    final colors = Theme.of(context).colorScheme;
    final speech = mic.mode == InputMode.speech;
    final example = mic.step == 10 ? '“ten, twenty, thirty”' : 'a total';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        DecoratedBox(
          decoration: BoxDecoration(
            color: colors.surfaceContainer,
            borderRadius: BorderRadius.circular(26),
          ),
          child: Padding(
            padding: const EdgeInsets.all(4),
            child: Row(
              children: [
                _choice(
                  context,
                  InputMode.tap,
                  'Tap',
                  Icons.touch_app_outlined,
                ),
                _choice(context, InputMode.sounds, 'Sounds', Icons.graphic_eq),
                _choice(
                  context,
                  InputMode.speech,
                  'Speech',
                  Icons.mic_none_rounded,
                ),
              ],
            ),
          ),
        ),
        if (mic.mode != InputMode.tap) ...[
          const SizedBox(height: 12),
          Text(
            speech
                ? 'Say $example or “add six”. Use Record for pauses. Start listening may send audio to a speech service.'
                : 'Each distinct sound adds ${mic.step}. Pause briefly between sounds. Audio stays on this device.',
          ),
          if (speech)
            Wrap(
              spacing: 8,
              children: [
                FilledButton.tonalIcon(
                  style: FilledButton.styleFrom(enableFeedback: false),
                  onPressed: () {
                    mic.stop();
                    showDialog<void>(
                      context: context,
                      builder: (_) => RecordingDialog(mic: mic),
                    );
                  },
                  icon: const Icon(Icons.fiber_manual_record, size: 16),
                  label: const Text('Record'),
                ),
                TextButton.icon(
                  onPressed: () => _edit(mic.transcript),
                  icon: Icon(
                    mic.transcript == null
                        ? Icons.keyboard
                        : Icons.edit_outlined,
                  ),
                  label: Text(mic.transcript == null ? 'Type' : 'Edit'),
                ),
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(enableFeedback: false),
                  onPressed: () {
                    mic.stop();
                    showDialog<void>(
                      context: context,
                      barrierDismissible: false,
                      builder: (_) => HandsFreeDialog(mic: mic),
                    );
                  },
                  icon: const Icon(Icons.hearing, size: 18),
                  label: const Text('Hands-free'),
                ),
              ],
            ),
          if (mic.transcript case final text?)
            Text('Heard “$text”', maxLines: 3, overflow: TextOverflow.ellipsis),
          if (mic.status.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Wrap(
                spacing: 12,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Semantics(
                    liveRegion: true,
                    child: Text(
                      mic.status,
                      style: const TextStyle(fontWeight: FontWeight.w600),
                    ),
                  ),
                  if (mic.canUndo)
                    TextButton(onPressed: mic.undo, child: const Text('Undo')),
                  if (mic.pending case final reading?)
                    for (final value in [reading.last, ?reading.alternative])
                      OutlinedButton(
                        onPressed: () => mic.confirm(reading, value),
                        child: Text(
                          reading.warning == null
                              ? 'Set to $value'
                              : 'Use $value',
                        ),
                      ),
                  if (mic.transcript != null && !mic.canUndo)
                    TextButton(
                      onPressed: mic.stop,
                      child: const Text('Cancel'),
                    ),
                  if (mic.active && !speech)
                    SizedBox(
                      width: 92,
                      child: ValueListenableBuilder(
                        valueListenable: mic.level,
                        builder: (_, value, _) => LinearProgressIndicator(
                          value: value,
                          semanticsLabel: 'Sound level',
                        ),
                      ),
                    ),
                ],
              ),
            ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: FilledButton(
                  key: _listen,
                  onPressed: mic.toggle,
                  style: FilledButton.styleFrom(
                    // A system click as the microphone starts can count as a burst.
                    enableFeedback: false,
                    minimumSize: const Size(48, 50),
                    backgroundColor: mic.active
                        ? const Color(0xffff692e)
                        : colors.onSurface,
                    foregroundColor: mic.active
                        ? const Color(0xff23201d)
                        : colors.surface,
                  ),
                  child: Text(mic.active ? 'Stop' : 'Start listening'),
                ),
              ),
              if (speech) ...[
                const SizedBox(width: 10),
                IconButton.filledTonal(
                  tooltip: 'Speech settings',
                  constraints: const BoxConstraints.tightFor(
                    width: 50,
                    height: 50,
                  ),
                  icon: const Icon(Icons.settings_outlined),
                  onPressed: () {
                    if (mic.active) mic.stop();
                    showDialog<void>(
                      context: context,
                      builder: (_) => const SpeechSettings(),
                    );
                  },
                ),
              ],
            ],
          ),
        ],
      ],
    );
  }

  Widget _choice(
    BuildContext context,
    InputMode mode,
    String title,
    IconData icon,
  ) {
    final colors = Theme.of(context).colorScheme;
    final selected = mic.mode == mode;
    return Expanded(
      child: TextButton(
        style: TextButton.styleFrom(
          enableFeedback: !mic.active,
          foregroundColor: selected ? colors.surface : colors.onSurface,
          backgroundColor: selected ? colors.onSurface : null,
          minimumSize: const Size(48, 48),
          padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 6),
        ),
        onPressed: () => mic.select(mode),
        child: Semantics(
          selected: selected,
          child: Wrap(
            spacing: 5,
            alignment: WrapAlignment.center,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [Icon(icon, size: 19), Text(title)],
          ),
        ),
      ),
    );
  }
}
