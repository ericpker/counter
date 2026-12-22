import 'dart:typed_data';
import 'dart:ui' show Tristate;

import 'package:counter/main.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

const mic = MethodChannel('counter/microphone');

void main() {
  late List<MethodCall> calls;
  late int saved;

  Future<void> open(WidgetTester tester) async {
    calls = [];
    saved = 0;
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(mic, (
      call,
    ) async {
      calls.add(call);
      return true;
    });
    await tester.pumpWidget(
      CounterApp(
        load: () async => saved,
        save: (n) async {
          saved = n;
        },
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> tap(WidgetTester tester, String text) async {
    final button = find.text(text);
    expect(button, findsOneWidget);
    await tester.ensureVisible(button);
    await tester.tap(button);
    await tester.pumpAndSettle();
  }

  Future<void> event(
    WidgetTester tester,
    int id,
    String name, [
    Object? data,
  ]) async {
    final call = MethodCall(name, {'id': id, 'data': data});
    await tester.binding.defaultBinaryMessenger.handlePlatformMessage(
      mic.name,
      mic.codec.encodeMethodCall(call),
      (_) {},
    );
    await tester.pumpAndSettle();
  }

  int current() =>
      (calls.lastWhere((c) => c.method == 'start').arguments as Map)['id']
          as int;

  Future<int> start(WidgetTester tester, {bool sounds = false}) async {
    await tap(tester, sounds ? 'Start listening' : 'Quick phrase');
    final id = current();
    await event(tester, id, 'ready');
    expect(find.text('Listening…'), findsOneWidget);
    return id;
  }

  testWidgets('selected mode is announced on its labeled button', (
    tester,
  ) async {
    await open(tester);
    await tap(tester, 'Sounds');
    final button = tester.getSemantics(find.text('Sounds'));
    expect(button.label, 'Sounds');
    expect(button.flagsCollection.isButton, isTrue);
    expect(button.flagsCollection.isSelected, Tristate.isTrue);
    await tap(tester, 'Speech');
    expect(
      tester.getSemantics(find.text('Sounds')).flagsCollection.isSelected,
      Tristate.isFalse,
    );
  });

  testWidgets(
    'manual corrections during recording emit no system clicks or haptics',
    (tester) async {
      await open(tester);
      await tap(tester, 'Sounds');
      final feedback = <String>[];
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        (call) async {
          if (call.method == 'SystemSound.play' ||
              call.method == 'HapticFeedback.vibrate')
            feedback.add(call.method);
          return null;
        },
      );
      await start(tester, sounds: true);
      await tester.tap(find.byIcon(Icons.add));
      await tester.pumpAndSettle();
      await tap(tester, 'Subtract one');
      await tap(tester, 'Stop');
      expect(feedback, isEmpty);
      await tester.tap(find.byIcon(Icons.add));
      await tester.pumpAndSettle();
      expect(feedback, contains('HapticFeedback.vibrate'));
    },
  );

  testWidgets('the user can reach Stop and Undo on a short display', (
    tester,
  ) async {
    await open(tester);
    tester.view.physicalSize = const Size(320, 568);
    await tester.pumpAndSettle();
    await tap(tester, 'Speech');
    void visible(String text) {
      final box = tester.getRect(find.text(text));
      expect(box.top, greaterThanOrEqualTo(0));
      expect(box.bottom, lessThanOrEqualTo(568), reason: text);
    }

    visible('Quick phrase');
    visible('Hands-free');
    final id = await start(tester);
    visible('Stop');
    await event(tester, id, 'speech', 'one two');
    visible('Undo');
    visible('Quick phrase');
    visible('Hands-free');
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'a Sounds action still on screen cannot open Quick phrase after a mode change',
    (tester) async {
      await open(tester);
      await tap(tester, 'Sounds');
      await tester.tap(find.text('Speech'));
      // Release the second touch before Flutter redraws the new buttons.
      await tester.tap(find.text('Start listening'));
      await tester.pumpAndSettle();
      expect(calls, isEmpty);
      expect(find.text('Hands-free'), findsOneWidget);
    },
  );

  for (final repaint in [false, true]) {
    testWidgets(
      'Stop cannot start another session after Quick phrase ends (repaint $repaint)',
      (tester) async {
        await open(tester);
        await tap(tester, 'Speech');
        final id = await start(tester);
        final press = await tester.startGesture(
          tester.getCenter(find.text('Stop')),
        );
        await tester.binding.defaultBinaryMessenger.handlePlatformMessage(
          mic.name,
          mic.codec.encodeMethodCall(
            MethodCall('speech', {'id': id, 'data': 'add seven'}),
          ),
          (_) {},
        );
        if (repaint) await tester.pump();
        await press.up();
        await tester.pumpAndSettle();
        expect(calls.where((c) => c.method == 'start'), hasLength(1));
        expect(find.text('Hands-free'), findsOneWidget);
        expect(find.text('Set to 7'), findsOneWidget);
        expect(saved, 0);
      },
    );
  }

  testWidgets('a sound session counts four bursts and discards stale levels', (
    tester,
  ) async {
    await open(tester);
    await tap(tester, 'Sounds');
    expect(calls, isEmpty);
    final id = await start(tester, sounds: true);
    final levels = Float64List.fromList([
      for (var i = 0; i < 4; i++) ...[
        ...List.filled(18, 0.0),
        ...List.filled(5, 0.2),
      ],
    ]);
    await event(tester, id, 'levels', levels);
    expect(saved, 4);
    expect(find.text('4'), findsOneWidget);
    await tap(tester, 'Stop');
    expect(calls.last.method, 'stop');
    final next = await start(tester, sounds: true);
    await event(tester, id, 'levels', levels);
    expect(saved, 4);
    await event(tester, next, 'levels', levels);
    expect(saved, 8);
    await event(tester, next, 'end', 'interrupted');
    expect(find.text('Start listening'), findsOneWidget);
    await event(tester, next, 'levels', levels);
    expect(saved, 8);
  });

  testWidgets('changing step stops the mic and discards late sound hits', (
    tester,
  ) async {
    await open(tester);
    await tap(tester, 'Tens');
    await tap(tester, 'Sounds');
    final id = await start(tester, sounds: true);
    final levels = Float64List.fromList([0.2, ...List.filled(17, 0.0), 0.3]);
    await event(tester, id, 'levels', levels);
    expect(saved, 20);
    await tap(tester, 'Ones');
    expect(calls.last.method, 'stop');
    await event(tester, id, 'levels', levels);
    expect(saved, 20);
    await event(tester, await start(tester, sounds: true), 'levels', levels);
    expect(saved, 22);
  });

  testWidgets('spoken values replace the total once and offer undo', (
    tester,
  ) async {
    await open(tester);
    await tester.tap(find.byIcon(Icons.add));
    await tester.pumpAndSettle();
    await tap(tester, 'Speech');
    expect(find.textContaining('may send audio'), findsOneWidget);
    expect(calls, isEmpty);
    final id = await start(tester);
    await event(tester, id, 'speech', 'one two three four');
    expect(saved, 4);
    await event(tester, id, 'speech', 'five');
    expect(saved, 4);
    await tap(tester, 'Undo');
    expect(saved, 1);
    final again = await start(tester);
    await event(tester, again, 'speech', 'zero');
    expect(saved, 1);
    expect(find.text('Undo'), findsNothing);
    expect(find.text('Quick phrase'), findsOneWidget);
  });

  testWidgets('check a miscount before saving, keep either result and undo', (
    tester,
  ) async {
    await open(tester);
    await tap(tester, 'Speech');
    final id = await start(tester);
    await event(tester, id, 'speech', '28, 29, 20, 21');
    expect(saved, 0);
    expect(
      find.textContaining('After 29, expected 30 but got 20'),
      findsOneWidget,
    );
    await event(tester, id, 'speech', 'four');
    await tap(tester, 'Use 31');
    expect(saved, 31);
    expect(find.text('Use 21'), findsNothing);
    await tap(tester, 'Undo');
    expect(saved, 0);
    await event(tester, await start(tester), 'speech', '98 99 100');
    expect(saved, 100);
    await event(tester, await start(tester), 'speech', '90 91');
    expect(saved, 100);
    expect(find.textContaining('expected 101 but got 90'), findsOneWidget);
    await tap(tester, 'Use 91');
    expect(saved, 91);
    await tap(tester, 'Undo');
    expect(saved, 100);
    await event(tester, await start(tester), 'speech', '1234');
    expect(saved, 100);
    await tap(tester, 'Use 1234');
    expect(saved, 1234);
  });

  testWidgets('a pending correction expires on retry, edit, reset and exit', (
    tester,
  ) async {
    await open(tester);
    tester.view.physicalSize = const Size(320, 568);
    await tap(tester, 'Speech');
    Future<void> repeat() async {
      await event(tester, await start(tester), 'speech', 'seven eight eight');
      expect(find.text('Use 9'), findsOneWidget);
      expect(tester.getRect(find.text('Use 9')).bottom, lessThanOrEqualTo(568));
    }

    await repeat();
    await tap(tester, 'Cancel');
    expect(saved, 0);
    await repeat();
    await start(tester);
    expect(find.text('Use 9'), findsNothing);
    await tap(tester, 'Stop');
    await repeat();
    await tester.ensureVisible(find.byIcon(Icons.add));
    await tester.tap(find.byIcon(Icons.add));
    await tester.pumpAndSettle();
    expect(saved, 1);
    expect(find.text('Use 9'), findsNothing);
    await repeat();
    await tap(tester, 'Reset');
    await tap(tester, 'Cancel');
    expect(find.text('Use 9'), findsNothing);
    await repeat();
    await tap(tester, 'Tap');
    expect(find.text('Use 9'), findsNothing);
    expect(saved, 1);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'tens and additions wait for review instead of overwriting the count',
    (tester) async {
      await open(tester);
      await tap(tester, 'Tens');
      await tap(tester, 'Speech');
      await event(tester, await start(tester), 'speech', 'ten twenty thirty');
      expect(saved, 0);
      expect(find.textContaining('ten twenty thirty'), findsOneWidget);
      await tap(tester, 'Set to 30');
      expect(saved, 30);
      await event(tester, await start(tester), 'speech', 'fifty');
      expect(find.textContaining('expected 40'), findsOneWidget);
      await tap(tester, 'Ones');
      expect(find.text('Use 50'), findsNothing);
      await event(tester, await start(tester), 'speech', 'add another ten');
      expect(saved, 30);
      expect(find.textContaining('30 + 10 = 40'), findsOneWidget);
      await tap(tester, 'Set to 40');
      expect(saved, 40);
      await tap(tester, 'Tens');
      await tap(tester, 'Undo');
      expect(saved, 30);
    },
  );

  testWidgets(
    'an uncertain phrase is visible and editable without changing the total',
    (tester) async {
      await open(tester);
      await tester.tap(find.byIcon(Icons.add));
      await tester.pumpAndSettle();
      await tap(tester, 'Speech');
      await event(tester, await start(tester), 'speech', 'ad 6 no wait 7');
      expect(saved, 1);
      expect(find.textContaining('ad 6 no wait 7'), findsOneWidget);
      await tap(tester, 'Edit');
      expect(find.text('Set to 7'), findsNothing);
      final field = find.byType(TextField);
      await tester.enterText(field, 'add 7');
      await tester.pumpAndSettle();
      expect(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.textContaining('ad 6 no wait 7'),
        ),
        findsOneWidget,
      );
      expect(find.text('1 + 7 = 8'), findsOneWidget);
      expect(saved, 1);
      await tap(tester, 'Set to 8');
      expect(saved, 8);
      await tap(tester, 'Undo');
      expect(saved, 1);
      expect(find.textContaining('ad 6 no wait 7'), findsNothing);
    },
  );

  testWidgets(
    'typed speech supports explicit batches and discards unconfirmed drafts',
    (tester) async {
      await open(tester);
      await tap(tester, 'Speech');
      await tap(tester, 'Type');
      await tester.enterText(
        find.byType(TextField),
        '10... add another 10... add 6',
      );
      await tester.pumpAndSettle();
      expect(find.text('10 + 10 + 6 = 26'), findsOneWidget);
      await tap(tester, 'Cancel');
      await tap(tester, 'Type');
      expect(find.text('Set to 26'), findsNothing);
      await tester.enterText(
        find.byType(TextField),
        '10... add another 10... add 6',
      );
      await tester.pumpAndSettle();
      await tap(tester, 'Set to 26');
      expect(saved, 26);
      expect(calls, isEmpty);
      await tap(tester, 'Undo');
      expect(saved, 0);
    },
  );

  testWidgets('tap, reset and mode changes cancel speech in progress', (
    tester,
  ) async {
    await open(tester);
    await tap(tester, 'Speech');
    final id = await start(tester);
    await tester.tap(find.byIcon(Icons.add));
    await tester.pumpAndSettle();
    await event(tester, id, 'speech', 'twenty');
    expect(saved, 1);
    final reset = await start(tester);
    await tap(tester, 'Reset');
    await event(tester, reset, 'speech', 'four');
    await tap(tester, 'Cancel');
    expect(saved, 1);
    await tap(tester, 'Quick phrase');
    final pending = current();
    await tap(tester, 'Tap');
    await event(tester, pending, 'ready');
    await event(tester, pending, 'speech', 'three');
    expect(find.text('Stop'), findsNothing);
    expect(saved, 1);
  });

  testWidgets('permission denial can be retried and touch stays available', (
    tester,
  ) async {
    await open(tester);
    await tap(tester, 'Sounds');
    await tap(tester, 'Start listening');
    await event(tester, current(), 'end', 'denied');
    expect(find.textContaining('Allow microphone'), findsOneWidget);
    await tester.tap(find.byIcon(Icons.add));
    await tester.pumpAndSettle();
    expect(saved, 1);
    await start(tester, sounds: true);
    await tap(tester, 'Tap');
  });
}
