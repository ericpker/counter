import 'dart:async';

import 'package:counter/english.dart';
import 'package:counter/main.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'recording_helpers.dart';

void main() {
  late List<MethodCall> calls;
  late List<int> saved;
  Completer<bool>? pending;
  bool failFinish = false;
  bool installed = true;

  Future<void> open(WidgetTester tester, {bool hasModel = true}) async {
    installed = hasModel;
    pending = null;
    failFinish = false;
    saved = [];
    calls = [];
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final messenger = tester.binding.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(keys, (call) async => call.arguments);
    messenger.setMockMethodCallHandler(audio, (call) async {
      calls.add(call);
      switch (call.method) {
        case 'status':
          return installed;
        case 'install':
          return installed = true;
        case 'start':
          return true;
        case 'startStream':
          expect(installed, isTrue);
          return pending?.future ?? Future.value(true);
        case 'finish':
          if (failFinish) throw PlatformException(code: 'unavailable');
          return null;
        case 'discard':
          return null;
        default:
          throw StateError('Unexpected audio method ${call.method}');
      }
    });
    await tester.pumpWidget(
      CounterApp(load: () async => 7, save: (n) async => saved.add(n)),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byType(Switch));
    await tester.pumpAndSettle();
    await tap(tester, 'Speech');
    expect(calls, isEmpty);
  }

  int current() =>
      (calls.lastWhere((c) => c.method == 'startStream').arguments as Map)['id']
          as int;
  Iterable<String> methods() => calls.map((c) => c.method);

  Future<int> start(WidgetTester tester) async {
    await tap(tester, 'Hands-free');
    await tap(tester, 'Start');
    final id = current();
    await event(tester, audio, 'ready', id);
    return id;
  }

  Future<void> hear(
    WidgetTester tester,
    int id,
    String text, {
    bool partial = false,
  }) => event(tester, audio, partial ? 'partial' : 'segment', {
    'id': id,
    'text': text,
  });

  testWidgets('setup needs permission to download and a separate Start', (
    tester,
  ) async {
    await open(tester, hasModel: false);
    await tap(tester, 'Hands-free');
    expect(methods(), ['status']);
    expect(find.text('Start'), findsNothing);
    await tap(tester, 'Download model');
    expect(methods(), ['status', 'install']);
    expect(find.text('Start').hitTestable(), findsOneWidget);
    await tap(tester, 'Cancel');
    expect(saved, isEmpty);
  });

  testWidgets(
    'preview crosses pauses and Stop waits for the last phrase before one edit and Undo',
    (tester) async {
      await open(tester);
      final id = await start(tester);
      final words =
          (calls.lastWhere((call) => call.method == 'startStream').arguments
              as Map)['vocabulary'];
      expect(words, containsAll(englishVocabulary));
      expect(
        words,
        containsAll([
          'do not add',
          "don't add",
          'never add',
          'cancel',
          'at ten',
          'one two',
        ]),
      );
      await hear(tester, id, 'add');
      await tester.pump(const Duration(seconds: 100));
      expect(find.textContaining('1:40'), findsOneWidget);
      await hear(tester, id, 'ten');
      expect(find.text('Preview 17'), findsOneWidget);
      await hear(tester, id, 'add another six', partial: true);
      expect(find.textContaining('another six'), findsOneWidget);
      await hear(tester, id, 'add another ten', partial: true);
      expect(find.textContaining('another six'), findsNothing);
      expect(find.text('Preview 17'), findsOneWidget);
      await hear(tester, id, 'add another ten');
      expect(find.text('Preview 27'), findsOneWidget);
      await event(tester, keys, 'adjust', 1);
      await tap(tester, 'Stop');
      expect(calls.last.arguments, id);
      expect(methods(), ['status', 'startStream', 'finish']);
      expect(find.byType(TextField), findsNothing);
      await hear(tester, id, 'add six');
      await event(tester, audio, 'finished', id);
      expect(find.text('7 + 10 + 10 + 6 = 33'), findsOneWidget);
      expect(saved, isEmpty);
      await tester.enterText(
        find.byType(TextField),
        'add ten add another ten add seven',
      );
      await tester.pumpAndSettle();
      await hear(tester, id, 'add six');
      await event(tester, audio, 'finished', id);
      expect(find.textContaining('add another ten add six'), findsOneWidget);
      await tap(tester, 'Set to 34');
      expect(saved, [34]);
      await tap(tester, 'Undo');
      expect(saved, [34, 7]);
    },
  );

  testWidgets(
    'cancel pending start, reject stale results across Record and a new session',
    (tester) async {
      await open(tester);
      pending = Completer<bool>();
      await tap(tester, 'Hands-free');
      await tap(tester, 'Start');
      final id = current();
      await tap(tester, 'Cancel');
      expect(calls.last.method, 'discard');
      expect(calls.last.arguments, id);
      await tap(tester, 'Record');
      final clip = calls.last.arguments as int;
      expect(clip, isNot(id));
      pending!.complete(false);
      pending = null;
      await event(tester, audio, 'ready', id);
      expect(find.textContaining('Waiting for microphone'), findsOneWidget);
      await tap(tester, 'Cancel');
      final next = await start(tester);
      expect(next, isNot(id));
      expect(next, isNot(clip));
      await hear(tester, id, 'add ten');
      await event(tester, audio, 'end', {'id': clip, 'reason': 'interrupted'});
      await hear(tester, next, 'add six');
      expect(find.text('Preview 13'), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(calls.last.method, 'discard');
      expect(calls.last.arguments, next);
      expect(saved, isEmpty);
    },
  );

  testWidgets(
    'fifteen minutes triggers one final flush and preserves step warnings across segments',
    (tester) async {
      await open(tester);
      await tap(tester, 'Tens');
      final id = await start(tester);
      await hear(tester, id, 'ten twenty');
      await hear(tester, id, 'forty');
      expect(find.textContaining('expected 30'), findsOneWidget);
      await tester.pump(const Duration(minutes: 15));
      await tester.pumpAndSettle();
      expect(methods().where((m) => m == 'finish'), hasLength(1));
      await event(tester, audio, 'finished', id);
      expect(saved, isEmpty);
      await tap(tester, 'Use 30');
      expect(saved, [30]);
    },
  );

  testWidgets(
    'an interruption keeps only completed words and never restarts the mic',
    (tester) async {
      await open(tester);
      final id = await start(tester);
      await hear(tester, id, 'add ten');
      await hear(tester, id, 'add two', partial: true);
      await event(tester, audio, 'end', {'id': id, 'reason': 'interrupted'});
      expect(find.textContaining('incomplete'), findsOneWidget);
      await hear(tester, id, 'add two');
      expect(find.textContaining('add two'), findsNothing);
      expect(find.text('Set to 17'), findsOneWidget);
      await tap(tester, 'Cancel');
      expect(methods().where((m) => m == 'startStream'), hasLength(1));
      expect(saved, isEmpty);
    },
  );

  testWidgets(
    'failed flush leaves uncertain text editable with Stop and Cancel reachable on small screens',
    (tester) async {
      await open(tester);
      final id = await start(tester);
      await hear(tester, id, 'add six no wait seven');
      tester.platformDispatcher.textScaleFactorTestValue = 2;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      for (final size in [const Size(320, 520), const Size(568, 320)]) {
        tester.view.physicalSize = size;
        await tester.pumpAndSettle();
        expect(find.text('Stop').hitTestable(), findsOneWidget);
        expect(find.text('Cancel').hitTestable(), findsOneWidget);
      }
      failFinish = true;
      await tap(tester, 'Stop');
      expect(find.textContaining('incomplete'), findsOneWidget);
      expect(find.textContaining('Set to '), findsNothing);
      await tester.enterText(find.byType(TextField), 'add seven');
      await tester.pumpAndSettle();
      await tap(tester, 'Set to 14');
      expect(saved, [14]);
    },
  );

  testWidgets(
    'denial or missing model never opens the Android speech service',
    (tester) async {
      await open(tester);
      final live = <MethodCall>[];
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        const MethodChannel('counter/microphone'),
        (call) async {
          live.add(call);
          return true;
        },
      );
      await tap(tester, 'Hands-free');
      await tap(tester, 'Start');
      await event(tester, audio, 'end', {'id': current(), 'reason': 'denied'});
      expect(find.textContaining('Allow microphone'), findsOneWidget);
      await tap(tester, 'Start');
      installed = false;
      await event(tester, audio, 'end', {'id': current(), 'reason': 'missing'});
      expect(find.text('Download model'), findsOneWidget);
      expect(methods(), isNot(contains('install')));
      expect(live, isEmpty);
      await tap(tester, 'Cancel');
      expect(saved, isEmpty);
    },
  );

  testWidgets('stalled startup and final flush release their sessions', (
    tester,
  ) async {
    await open(tester);
    await tap(tester, 'Hands-free');
    await tap(tester, 'Start');
    final stalled = current();
    await tester.pump(const Duration(seconds: 46));
    expect(calls.last.method, 'discard');
    expect(calls.last.arguments, stalled);
    await tap(tester, 'Start');
    final next = current();
    await event(tester, audio, 'ready', next);
    await hear(tester, next, 'one two');
    await tap(tester, 'Stop');
    await tester.pump(const Duration(seconds: 16));
    expect(calls.last.method, 'discard');
    expect(calls.last.arguments, next);
    await event(tester, audio, 'finished', next);
    expect(find.textContaining('incomplete'), findsOneWidget);
    await tap(tester, 'Set to 2');
    expect(saved, [2]);
  });

  testWidgets(
    'primary Speech action stays local and Quick phrase alone invokes Android speech',
    (tester) async {
      await open(tester);
      final live = <MethodCall>[];
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        const MethodChannel('counter/microphone'),
        (call) async {
          live.add(call);
          return true;
        },
      );
      expect(
        find.ancestor(
          of: find.text('Hands-free'),
          matching: find.byType(FilledButton),
        ),
        findsOneWidget,
      );
      await start(tester);
      await tap(tester, 'Cancel');
      expect(live, isEmpty);
      expect(
        find.textContaining('Quick phrase may send audio'),
        findsOneWidget,
      );
      await tap(tester, 'Quick phrase');
      expect(live.single.method, 'start');
      expect((live.single.arguments as Map)['mode'], 'speech');
      await tap(tester, 'Stop');
      expect(live.last.method, 'stop');
      expect(saved, isEmpty);
    },
  );

  testWidgets(
    'a held Stop cannot restart local recognition after an interruption',
    (tester) async {
      await open(tester);
      final id = await start(tester);
      final press = await tester.startGesture(
        tester.getCenter(find.text('Stop')),
      );
      await tester.binding.defaultBinaryMessenger.handlePlatformMessage(
        audio.name,
        audio.codec.encodeMethodCall(
          MethodCall('end', {'id': id, 'reason': 'interrupted'}),
        ),
        (_) {},
      );
      await tester.pump();
      await press.up();
      await tester.pumpAndSettle();
      expect(methods().where((m) => m == 'startStream'), hasLength(1));
      expect(find.text('No speech recognized.'), findsOneWidget);
      await tap(tester, 'Cancel');
    },
  );

  testWidgets(
    'an interruption before listening allows retry, after ready it leaves an empty review',
    (tester) async {
      await open(tester);
      await tap(tester, 'Hands-free');
      await tap(tester, 'Start');
      final first = current();
      await event(tester, audio, 'end', {'id': first, 'reason': 'interrupted'});
      expect(find.text('Start').hitTestable(), findsOneWidget);
      await tap(tester, 'Start');
      final next = current();
      expect(next, isNot(first));
      await event(tester, audio, 'ready', next);
      await hear(tester, next, 'add two', partial: true);
      final stop = tester.getCenter(find.text('Stop'));
      await event(tester, audio, 'end', {'id': next, 'reason': 'interrupted'});
      await tester.tapAt(stop);
      await tester.pumpAndSettle();
      expect(methods(), [
        'status',
        'startStream',
        'discard',
        'startStream',
        'discard',
      ]);
      expect(find.text('Start'), findsNothing);
      expect(find.textContaining('Listening interrupted.'), findsOneWidget);
      expect(find.text('No speech recognized.'), findsOneWidget);
      expect(find.textContaining('add two'), findsNothing);
      expect(saved, isEmpty);
      await tester.enterText(find.byType(TextField), 'add ten');
      await tester.pumpAndSettle();
      await tap(tester, 'Set to 17');
      expect(saved, [17]);
    },
  );

  for (final (size, scale) in [
    (const Size(320, 568), 1.0),
    (const Size(390, 844), 1.5),
    (const Size(844, 390), 1.0),
  ]) {
    testWidgets(
      'Stop stays put through warnings and partial guesses at $size × $scale',
      (tester) async {
        await open(tester);
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        tester.view.physicalSize = size;
        await tester.pumpAndSettle();
        final id = await start(tester);
        final stop = find.text('Stop');
        final initial = tester.getCenter(stop);
        await hear(tester, id, 'add ten');
        await hear(tester, id, 'add another six', partial: true);
        expect(tester.getCenter(stop), initial);
        await tap(tester, 'Cancel');

        final next = await start(tester);
        await hear(
          tester,
          next,
          'thirty one thirty two thirty three thirty four thirty five thirty six thirty seven thirty nine',
        );
        expect(tester.getCenter(stop), initial);
        await hear(
          tester,
          next,
          'forty forty one forty two forty three forty four forty five forty six',
          partial: true,
        );
        expect(tester.getCenter(stop), initial);
        await tester.tapAt(initial);
        await tester.pumpAndSettle();
        expect(calls.last.method, 'finish');
        expect(calls.last.arguments, next);
        await tap(tester, 'Cancel');
      },
    );
  }

  for (final (size, scale, words, confirm, value) in [
    (const Size(390, 844), 1.0, 'add ten', 'Set to 17', 17),
    (const Size(320, 568), 2.0, '28 29 20 21', 'Use 31', 31),
    (const Size(844, 390), 1.0, 'add ten', 'Set to 17', 17),
  ]) {
    testWidgets(
      'double Stop leaves processing and review untouched at $size × $scale',
      (tester) async {
        await open(tester);
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        tester.view.physicalSize = size;
        await tester.pumpAndSettle();
        final id = await start(tester);
        await hear(tester, id, words);
        final stop = tester.getCenter(find.text('Stop'));
        final cancel = tester.getCenter(find.text('Cancel'));
        await tester.tapAt(stop);
        await tester.pump(const Duration(milliseconds: 95));
        await tester.tapAt(stop);
        await tester.pumpAndSettle();
        expect(methods(), ['status', 'startStream', 'finish']);
        expect(tester.getCenter(find.text('Cancel')), cancel);
        await event(tester, audio, 'finished', id);
        await tester.tapAt(stop);
        await tester.pumpAndSettle();
        expect(saved, isEmpty);
        expect(tester.testTextInput.isVisible, isFalse);
        expect(tester.getCenter(find.text('Cancel')), cancel);
        expect(find.text('Stop').hitTestable(), findsNothing);
        expect(find.bySemanticsLabel('Stop'), findsNothing);
        await tap(tester, confirm);
        expect(saved, [value]);
      },
    );
  }

  testWidgets('double Stop after a failed empty flush cannot reopen the mic', (
    tester,
  ) async {
    await open(tester);
    await start(tester);
    failFinish = true;
    final stop = tester.getCenter(find.text('Stop'));
    await tester.tapAt(stop);
    await tester.pumpAndSettle();
    await tester.tapAt(stop);
    await tester.pumpAndSettle();
    expect(methods(), ['status', 'startStream', 'finish', 'discard']);
    expect(find.text('No speech recognized.'), findsOneWidget);
    expect(saved, isEmpty);
    await tap(tester, 'Cancel');
  });

  testWidgets('long sessions leave correction and confirmation within reach', (
    tester,
  ) async {
    await open(tester);
    final id = await start(tester);
    final text = List.filled(250, 'add ten').join(' ');
    await hear(tester, id, text);
    expect(find.text('Preview 2507'), findsOneWidget);
    await tap(tester, 'Stop');
    await event(tester, audio, 'finished', id);
    expect(find.text('Set to 2507').hitTestable(), findsOneWidget);
    expect(
      tester.widget<TextField>(find.byType(TextField)).controller!.text,
      text,
    );
    await tester.enterText(find.byType(TextField), 'add 6');
    await tester.pumpAndSettle();
    expect(find.textContaining('Heard “$text”'), findsOneWidget);
    expect(find.byType(TextField).hitTestable(), findsOneWidget);
    expect(find.text('Set to 13').hitTestable(), findsOneWidget);
    await tap(tester, 'Set to 13');
    expect(saved, [13]);
  });

  for (final (original, button, edit, fresh, total) in [
    ('add ten', 'Set to 17', 'add fifteen', 'Set to 22', 22),
    ('28 29 20 21', 'Use 31', '38 39 30 31', 'Use 41', 41),
  ]) {
    testWidgets('a held $button needs a fresh tap after a keyboard edit', (
      tester,
    ) async {
      await open(tester);
      final id = await start(tester);
      await hear(tester, id, original);
      await tap(tester, 'Stop');
      await event(tester, audio, 'finished', id);
      await tester.showKeyboard(find.byType(TextField));
      final press = await tester.startGesture(
        tester.getCenter(find.text(button)),
      );
      tester.testTextInput.enterText(edit);
      await tester.pump();
      expect(find.text(fresh), findsOneWidget);
      await press.up();
      await tester.pumpAndSettle();
      expect(saved, isEmpty);
      await tap(tester, fresh);
      expect(saved, [total]);
    });
  }

  testWidgets(
    'pending edits and active composition block confirmation before repaint',
    (tester) async {
      await open(tester);
      await tap(tester, 'Type');
      final field = find.byType(TextField);
      for (final update in [
        const TextEditingValue(text: 'seventeen'),
        const TextEditingValue(
          text: 'add ten',
          composing: TextRange(start: 4, end: 7),
        ),
      ]) {
        await tester.enterText(field, 'add ten');
        await tester.pumpAndSettle();
        final press = await tester.startGesture(
          tester.getCenter(find.text('Set to 17')),
        );
        tester.testTextInput.updateEditingValue(update);
        await tester.idle();
        await press.up();
        await tester.pumpAndSettle();
        expect(saved, isEmpty);
      }
      expect(find.text('Set to 17'), findsNothing);
      await tester.enterText(field, 'add ten');
      await tester.pumpAndSettle();
      await tap(tester, 'Set to 17');
      expect(saved, [17]);
    },
  );
}
