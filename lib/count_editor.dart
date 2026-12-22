import 'package:material_ui/material_ui.dart';

import 'microphone.dart';

/// Keep recording controls outside the scrollable instructions. Use the
/// current keyboard inset immediately so an old portrait inset cannot squeeze
/// the footer off a landscape screen while the keyboard is resizing.
class CountDialog extends StatelessWidget {
  const CountDialog({
    super.key,
    required this.title,
    required this.content,
    this.action,
    this.alignment,
  });

  final String title;
  final Widget content;
  final Widget? action;
  final Alignment? alignment;

  @override
  Widget build(BuildContext context) {
    final keyboard = MediaQuery.viewInsetsOf(context).bottom;
    return Padding(
      padding: EdgeInsets.only(bottom: keyboard),
      child: MediaQuery.removeViewInsets(
        context: context,
        removeBottom: true,
        child: AlertDialog(
          alignment: alignment,
          scrollable: true,
          insetPadding: const EdgeInsets.symmetric(
            horizontal: 24,
            vertical: 12,
          ),
          title: Text(title),
          content: content,
          actions: [
            TextButton(
              style: TextButton.styleFrom(enableFeedback: false),
              onPressed: () => Navigator.pop(context),
              child: const Text('Cancel'),
            ),
            ?action,
          ],
        ),
      ),
    );
  }
}

/// Shared by typed counts, live recognition and recorded audio. The original
/// phrase stays available while corrections are made to a separate draft.
class CountEditor extends StatefulWidget {
  const CountEditor({super.key, required this.mic, this.original});

  final Microphone mic;
  final String? original;

  @override
  State<CountEditor> createState() => _CountEditorState();
}

class _CountEditorState extends State<CountEditor> {
  late final int _base;
  late final _draft = TextEditingController(text: widget.original);

  @override
  void initState() {
    super.initState();
    _base = widget.mic.read();
  }

  @override
  void dispose() {
    _draft.dispose();
    super.dispose();
  }

  // A long stream may produce hundreds of terms. Keep the full words
  // and equation available without pushing the editor or choices away.
  Widget _detail(String text) {
    if (text.length <= 120) return Text(text);
    return ConstrainedBox(
      constraints: const BoxConstraints(maxHeight: 112),
      child: SingleChildScrollView(primary: false, child: Text(text)),
    );
  }

  bool _composing(TextEditingValue draft) =>
      draft.isComposingRangeValid && !draft.composing.isCollapsed;

  void _apply(String shown, int value) {
    // The keyboard can update between a press and the next frame, even
    // when the new words would produce the same total.
    final current = _draft.value;
    if (current.text != shown || _composing(current)) return;
    if (widget.mic.applyEdit(shown, value, _base)) {
      Navigator.pop(context);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (widget.original case final original?)
          ValueListenableBuilder(
            valueListenable: _draft,
            builder: (_, draft, _) {
              if (original.isNotEmpty && original == draft.text) {
                return const SizedBox.shrink();
              }
              return Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: _detail(
                  original.isEmpty
                      ? 'No speech recognized.'
                      : 'Heard “$original”',
                ),
              );
            },
          ),
        TextField(
          controller: _draft,
          decoration: InputDecoration(
            labelText: widget.original == null ? 'Count' : 'Edit transcript',
            hintText: '10, add 10, add 6',
            border: const OutlineInputBorder(),
          ),
          minLines: 1,
          maxLines: 4,
          textInputAction: TextInputAction.done,
          autocorrect: false,
          enableSuggestions: false,
          enableIMEPersonalizedLearning: false,
        ),
        const SizedBox(height: 8),
        ValueListenableBuilder(
          valueListenable: _draft,
          builder: (_, draft, _) {
            final reading = _composing(draft)
                ? null
                : widget.mic.preview(draft.text);
            final message = draft.text.trim().isEmpty
                ? 'Enter a total from 1 to 999,999 or “add 6” to add to $_base.'
                : reading == null
                ? 'Could not read the whole count. Remove extra words or enter the intended total.'
                : reading.warning ??
                      reading.calculation ??
                      'Current total is $_base.';
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                Semantics(liveRegion: true, child: _detail(message)),
                if (reading != null) ...[
                  const SizedBox(height: 10),
                  if (reading.warning != null)
                    for (final n in [reading.last, ?reading.alternative])
                      OutlinedButton(
                        key: ValueKey((draft.text, n)),
                        onPressed: () => _apply(draft.text, n),
                        child: Text('Use $n'),
                      )
                  else
                    FilledButton(
                      key: ValueKey((draft.text, reading.last)),
                      onPressed: () => _apply(draft.text, reading.last),
                      child: Text('Set to ${reading.last}'),
                    ),
                ],
              ],
            );
          },
        ),
      ],
    );
  }
}
