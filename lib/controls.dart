import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import 'input_controls.dart';
import 'microphone.dart';

const _ink = Color(0xff23201d);
const _paper = Color(0xfffaf7ef);
const _orange = Color(0xffff682e);

ThemeData counterTheme(Brightness brightness) {
  final dark = brightness == Brightness.dark;
  final colors = ColorScheme.fromSeed(
    seedColor: _orange,
    brightness: brightness,
  );
  return ThemeData(
    useMaterial3: true,
    colorScheme: colors.copyWith(
      primary: dark ? _orange : _ink,
      onSurface: dark ? _paper : _ink,
      surface: dark ? _ink : _paper,
      surfaceContainer: dark
          ? const Color(0xff35312c)
          : const Color(0xffefebe2),
    ),
  );
}

class CounterControls extends StatelessWidget {
  const CounterControls({
    super.key,
    required this.mic,
    required this.count,
    required this.onAdd,
    required this.onSubtract,
    required this.onReset,
    required this.onRetry,
    required this.volume,
    required this.onToggle,
  });

  final Microphone mic;
  final int count;
  final VoidCallback onAdd;
  final VoidCallback? onSubtract;
  final VoidCallback? onReset;
  final VoidCallback? onRetry;
  final bool volume;
  final ValueChanged<bool>? onToggle;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return LayoutBuilder(
      builder: (context, size) {
        final wide = size.maxWidth > size.maxHeight && size.maxWidth >= 520;
        final hasMic = mic.mode != InputMode.tap;
        final width = math.min(size.maxWidth, wide ? 840.0 : 510.0);
        final buttonSize = math.min(
          width * (wide ? .38 : .72),
          (size.maxHeight *
                  (wide
                      ? .5
                      : hasMic
                      ? .225
                      : .29))
              .clamp(140.0, 304.0),
        );
        final total = Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              'TOTAL',
              style: TextStyle(
                color: colors.onSurfaceVariant,
                fontSize: 13,
                fontWeight: FontWeight.w700,
                letterSpacing: 3,
              ),
            ),
            FittedBox(
              fit: BoxFit.scaleDown,
              child: Semantics(
                liveRegion: true,
                child: Text(
                  '$count',
                  style: TextStyle(
                    fontSize:
                        (size.maxHeight *
                                (wide
                                    ? .25
                                    : hasMic
                                    ? .12
                                    : .17))
                            .clamp(80.0, 180.0),
                    height: 1.1,
                    fontWeight: FontWeight.w800,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
              ),
            ),
          ],
        );
        final subtract = FilledButton.tonalIcon(
          onPressed: onSubtract,
          style: FilledButton.styleFrom(
            enableFeedback: !mic.active,
            minimumSize: const Size(162, 52),
            foregroundColor: colors.onSurface,
            backgroundColor: colors.surfaceContainer,
          ),
          icon: const Icon(Icons.remove, size: 24),
          label: const Text('Subtract one'),
        );
        final add = _CountButton(
          size: buttonSize,
          onPressed: onAdd,
          feedback: !mic.active,
        );
        return SingleChildScrollView(
          child: Center(
            child: SizedBox(
              width: width,
              child: ConstrainedBox(
                constraints: BoxConstraints(minHeight: size.maxHeight),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 20,
                    vertical: 14,
                  ),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Row(
                        children: [
                          const _Mark(),
                          const SizedBox(width: 10),
                          const Expanded(
                            child: Align(
                              alignment: Alignment.centerLeft,
                              child: FittedBox(
                                fit: BoxFit.scaleDown,
                                child: Text(
                                  'Counter',
                                  style: TextStyle(
                                    fontSize: 23,
                                    fontWeight: FontWeight.w700,
                                    letterSpacing: -.7,
                                  ),
                                ),
                              ),
                            ),
                          ),
                          TextButton.icon(
                            onPressed: onReset,
                            style: TextButton.styleFrom(
                              enableFeedback: !mic.active,
                            ),
                            icon: const Icon(Icons.restart_alt_rounded),
                            label: const Text('Reset'),
                          ),
                        ],
                      ),
                      if (onRetry != null)
                        RetryNotice(
                          message: 'Count not saved.',
                          onRetry: onRetry!,
                          feedback: !mic.active,
                        ),
                      if (wide)
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 8),
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  children: [
                                    total,
                                    const SizedBox(height: 12),
                                    subtract,
                                  ],
                                ),
                              ),
                              Expanded(child: Center(child: add)),
                            ],
                          ),
                        )
                      else ...[
                        Padding(
                          padding: EdgeInsets.symmetric(
                            vertical: hasMic ? 5 : 12,
                          ),
                          child: total,
                        ),
                        add,
                        Padding(
                          padding: EdgeInsets.symmetric(
                            vertical: hasMic ? 10 : 18,
                          ),
                          child: subtract,
                        ),
                      ],
                      SwitchListTile(
                        enableFeedback: !mic.active,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(20),
                        ),
                        tileColor: colors.surfaceContainer,
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: 16,
                          vertical: 6,
                        ),
                        title: const Text(
                          'Volume buttons',
                          style: TextStyle(fontWeight: FontWeight.w600),
                        ),
                        subtitle: Text(
                          volume
                              ? 'Up adds 1 · Down subtracts 1'
                              : 'Use the side keys to count',
                        ),
                        value: volume,
                        activeTrackColor: _orange,
                        activeThumbColor: _ink,
                        onChanged: onToggle,
                      ),
                      const SizedBox(height: 10),
                      InputControls(mic: mic),
                    ],
                  ),
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

class _CountButton extends StatelessWidget {
  const _CountButton({
    required this.size,
    required this.onPressed,
    required this.feedback,
  });
  final double size;
  final VoidCallback onPressed;
  final bool feedback;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      padding: const EdgeInsets.all(9),
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: Theme.of(context).colorScheme.surfaceContainer,
        border: Border.all(color: Theme.of(context).colorScheme.outlineVariant),
      ),
      child: FilledButton(
        onPressed: onPressed,
        style: FilledButton.styleFrom(
          enableFeedback: feedback,
          shape: const CircleBorder(),
          backgroundColor: _orange,
          foregroundColor: _ink,
          padding: EdgeInsets.zero,
          elevation: 4,
          shadowColor: const Color(0xff993009),
        ),
        child: Icon(Icons.add, size: size * .48, semanticLabel: 'Add one'),
      ),
    );
  }
}

class _Mark extends StatelessWidget {
  const _Mark();
  @override
  Widget build(BuildContext context) => Container(
    width: 38,
    height: 38,
    decoration: BoxDecoration(
      color: _ink,
      borderRadius: BorderRadius.circular(11),
    ),
    child: Center(
      child: Stack(
        alignment: Alignment.center,
        children: [
          Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              for (var i = 0; i < 4; ++i)
                Container(
                  width: 3,
                  height: 20,
                  margin: const EdgeInsets.symmetric(horizontal: 1.4),
                  decoration: BoxDecoration(
                    color: _paper,
                    borderRadius: BorderRadius.circular(3),
                  ),
                ),
            ],
          ),
          Transform.rotate(
            angle: -.48,
            child: Container(
              width: 29,
              height: 3.5,
              decoration: BoxDecoration(
                color: _orange,
                borderRadius: BorderRadius.circular(3),
              ),
            ),
          ),
        ],
      ),
    ),
  );
}

class RetryNotice extends StatelessWidget {
  const RetryNotice({
    super.key,
    required this.message,
    required this.onRetry,
    this.feedback = true,
  });
  final bool feedback;
  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Wrap(
    alignment: WrapAlignment.center,
    crossAxisAlignment: WrapCrossAlignment.center,
    children: [
      Text(
        message,
        style: TextStyle(color: Theme.of(context).colorScheme.error),
      ),
      TextButton(
        style: TextButton.styleFrom(enableFeedback: feedback),
        onPressed: onRetry,
        child: const Text('Retry'),
      ),
    ],
  );
}
