import 'dart:async';

import 'package:counter/english.dart';
import 'package:counter/main.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

const audio = MethodChannel('counter/recording');
const keys = MethodChannel('counter/volume');

void main() {
  late int saved;
  late List<MethodCall> calls;
  late bool installed;
  late String phrase;
  Completer<String>? delayed;
  Completer<bool>? download;
  bool fail = false;

  Future<void> open(WidgetTester tester) async {
    saved = 7;
    installed = false;
    phrase = 'ten add another ten add six';
    delayed = null;
    download = null;
    fail = false;
    calls = [];
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final messenger = tester.binding.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(keys, (call) async => call.arguments);
    messenger.setMockMethodCallHandler(audio, (call) async {
      calls.add(call);
      switch (call.method) {
        case 'start':
        case 'play':
          return true;
        case 'status':
          return installed;
        case 'install':
          if (download != null) return download!.future;
          if (fail) throw PlatformException(code: 'network');
          return installed = true;
        case 'remove':
          installed = false;
          return null;
        case 'read':
          expect(installed, isTrue);
          expect((call.arguments as Map)['vocabulary'], englishVocabulary);
          if (delayed != null) return delayed!.future;
          if (fail) throw PlatformException(code: 'unavailable');
          return phrase;
        case 'discard':
        case 'finish':
        case 'pause':
        case 'cancelInstall':
          return null;
        default:
          throw StateError('Unexpected audio method ${call.method}');
      }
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
    await tester.tap(find.byType(Switch));
    await tester.pumpAndSettle();
    await tap(tester, 'Speech');
    expect(calls, isEmpty);
  }

  int current() => calls.lastWhere((c) => c.method == 'start').arguments as int;
  Iterable<String> methods() => calls.map((c) => c.method);

  Future<int> record(WidgetTester tester) async {
    await tap(tester, 'Record');
    final id = current();
    await event(tester, audio, 'ready', id);
    return id;
  }

  Future<void> done(WidgetTester tester, int id) async {
    await event(tester, audio, 'recorded', {'id': id, 'ms': 36200});
  }

  testWidgets(
    'Stop and Cancel remain tappable at large text sizes after rotation',
    (tester) async {
      await open(tester);
      final id = await record(tester);
      tester.platformDispatcher.textScaleFactorTestValue = 2;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      for (final size in [const Size(320, 520), const Size(568, 320)]) {
        tester.view.physicalSize = size;
        await tester.pumpAndSettle();
        expect(
          find.text('Stop').hitTestable(),
          findsOneWidget,
          reason: '$size',
        );
        expect(find.text('Cancel').hitTestable(), findsOneWidget);
      }
      await tester.tap(find.text('Stop'));
      await tester.pumpAndSettle();
      expect(calls.last.method, 'finish');
      expect(calls.last.arguments, id);
      await tap(tester, 'Cancel');
    },
  );

  testWidgets('clip edits survive rotation while the keyboard changes height', (
    tester,
  ) async {
    await open(tester);
    installed = true;
    await done(tester, await record(tester));
    tester.platformDispatcher.textScaleFactorTestValue = 1.5;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    tester.view.physicalSize = const Size(320, 520);
    tester.view.viewInsets = const FakeViewPadding(bottom: 260);
    await tester.enterText(find.byType(TextField), '10 add 10 add 7');
    await tester.pumpAndSettle();
    tester.view.physicalSize = const Size(720, 360);
    tester.view.viewInsets = const FakeViewPadding(bottom: 180);
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await tap(tester, 'Set to 27');
    expect(saved, 27);
  });

  testWidgets(
    'the whole recording can be replayed, read locally and reviewed before applying once',
    (tester) async {
      await open(tester);
      final id = await record(tester);
      await tester.pump(const Duration(seconds: 32));
      expect(find.textContaining('0:32'), findsOneWidget);
      await event(tester, keys, 'adjust', 1);
      expect(saved, 7);
      await tap(tester, 'Stop');
      expect(calls.last.method, 'finish');
      expect(calls.last.arguments, id);
      await done(tester, id);
      expect(methods(), ['start', 'finish', 'status']);
      await tap(tester, 'Play');
      expect(calls.last.method, 'play');
      await event(tester, audio, 'played', id);
      expect(find.text('Play'), findsOneWidget);
      await tap(tester, 'Download and read');
      expect(methods(), containsAllInOrder(['install', 'read']));
      expect(find.text('10 + 10 + 6 = 26'), findsOneWidget);
      expect(saved, 7);
      await tap(tester, 'Set to 26');
      expect(saved, 26);
      expect(calls.last.method, 'discard');
      await done(tester, id);
      expect(saved, 26);
      await tap(tester, 'Undo');
      expect(saved, 7);
    },
  );

  testWidgets(
    'review a rejected phrase in a narrow view and edit the words directly',
    (tester) async {
      await open(tester);
      installed = true;
      phrase = 'ad 6 no wait 7';
      tester.view.physicalSize = const Size(320, 520);
      await tester.pumpAndSettle();
      await done(tester, await record(tester));
      expect(find.text('Set to 7'), findsNothing);
      expect(methods(), ['start', 'status', 'read']);
      await tester.enterText(find.byType(TextField), 'add seven');
      await tester.pumpAndSettle();
      expect(find.textContaining('ad 6 no wait 7'), findsOneWidget);
      expect(saved, 7);
      await tap(tester, 'Set to 14');
      expect(saved, 14);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'interruptions, retry, cancel and late results cannot change the tally',
    (tester) async {
      await open(tester);
      installed = true;
      final id = await record(tester);
      await event(tester, audio, 'end', {'id': id, 'reason': 'interrupted'});
      expect(find.textContaining('interrupted'), findsOneWidget);
      await tap(tester, 'Record again');
      final next = current();
      expect(next, isNot(id));
      await done(tester, id);
      expect(methods(), isNot(contains('read')));
      delayed = Completer<String>();
      await done(tester, next);
      expect(calls.last.method, 'read');
      await tap(tester, 'Cancel');
      expect(calls.last.method, 'discard');
      final last = await record(tester);
      delayed!.complete('twenty');
      delayed = null;
      await tester.pumpAndSettle();
      expect(find.text('Set to 20'), findsNothing);
      await event(tester, audio, 'end', {'id': last, 'reason': 'denied'});
      expect(find.textContaining('microphone access'), findsOneWidget);
      await tap(tester, 'Cancel');
      expect(saved, 7);
    },
  );

  testWidgets(
    'a failed model setup can be retried and a clip remains editable after a reader error',
    (tester) async {
      await open(tester);
      fail = true;
      await done(tester, await record(tester));
      await tap(tester, 'Download and read');
      expect(find.textContaining('Download failed'), findsOneWidget);
      fail = false;
      await tap(tester, 'Download and read');
      await tap(tester, 'Cancel');
      fail = true;
      await done(tester, await record(tester));
      expect(find.textContaining('Could not read'), findsOneWidget);
      await tester.enterText(find.byType(TextField), '20');
      await tester.pumpAndSettle();
      await tap(tester, 'Set to 20');
      expect(saved, 20);
    },
  );

  testWidgets(
    'a finished clip can be used manually without installing a model',
    (tester) async {
      await open(tester);
      await done(tester, await record(tester));
      await tap(tester, 'Type instead');
      await tester.enterText(find.byType(TextField), '28 29 20 21');
      await tester.pumpAndSettle();
      await tap(tester, 'Use 31');
      expect(methods(), isNot(contains('read')));
      expect(methods(), isNot(contains('install')));
      expect(saved, 31);
    },
  );

  testWidgets(
    'manage a separate model without opening the microphone or changing the total',
    (tester) async {
      await open(tester);
      await tester.tap(find.byTooltip('Speech settings'));
      await tester.pumpAndSettle();
      expect(methods(), ['status']);
      download = Completer<bool>();
      await tap(tester, 'Download model');
      await tap(tester, 'Cancel download');
      expect(methods(), contains('cancelInstall'));
      download!.complete(false);
      download = null;
      await tester.pumpAndSettle();
      await tap(tester, 'Download model');
      await tap(tester, 'Remove model');
      await tap(tester, 'Keep model');
      expect(installed, isTrue);
      await tap(tester, 'Remove model');
      await tap(tester, 'Confirm removal');
      expect(installed, isFalse);
      expect(methods(), isNot(contains('start')));
      expect(saved, 7);
      await tap(tester, 'Close');
    },
  );
}

Future<void> tap(WidgetTester tester, String label) async {
  final target = find.text(label);
  expect(target, findsOneWidget);
  await tester.ensureVisible(target);
  await tester.tap(target);
  await tester.pumpAndSettle();
}

Future<void> event(
  WidgetTester tester,
  MethodChannel channel,
  String method,
  Object data,
) async {
  await tester.binding.defaultBinaryMessenger.handlePlatformMessage(
    channel.name,
    channel.codec.encodeMethodCall(MethodCall(method, data)),
    (_) {},
  );
  await tester.pumpAndSettle();
}
