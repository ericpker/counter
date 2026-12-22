import 'dart:async';

import 'package:counter/main.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

const settings = MethodChannel('counter/speech-settings');
const mic = MethodChannel('counter/microphone');

void main() {
  late List<String> commands;
  late List<String> microphone;
  late String support;
  late int saved;
  Completer<String>? response;

  Future<void> open(WidgetTester tester) async {
    commands = [];
    microphone = [];
    support = 'available';
    saved = 42;
    tester.view.physicalSize = const Size(320, 568);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final messenger = tester.binding.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(mic, (call) async {
      microphone.add(call.method);
      return true;
    });
    messenger.setMockMethodCallHandler(settings, (call) async {
      commands.add(call.method);
      switch (call.method) {
        case 'check':
          if (response != null) return response!.future;
          return support;
        case 'download':
          return 'requested';
        case 'open':
          return 'manual';
        case 'close':
          return null;
        default:
          throw MissingPluginException();
      }
    });
    await tester.pumpWidget(
      CounterApp(
        load: () async => saved,
        save: (value) async {
          saved = value;
        },
      ),
    );
    await tester.pumpAndSettle();
    expect(find.byTooltip('Speech settings'), findsNothing);
    await tester.ensureVisible(find.text('Speech'));
    await tester.tap(find.text('Speech'));
    await tester.pumpAndSettle();
  }

  Future<void> tap(WidgetTester tester, String label) async {
    final target = label == 'Speech settings'
        ? find.byTooltip(label)
        : find.text(label);
    expect(target, findsOneWidget);
    await tester.ensureVisible(target);
    await tester.tap(target);
    await tester.pumpAndSettle();
  }

  testWidgets('check availability, request explicitly and confirm on recheck', (
    tester,
  ) async {
    await open(tester);
    expect(commands, isEmpty);
    await tap(tester, 'Speech settings');
    expect(commands, ['check']);
    expect(find.textContaining('available to download'), findsOneWidget);
    final request = find.text('Request download');
    await tester.ensureVisible(request);
    await tester.tap(request);
    await tester.tap(request);
    await tester.pumpAndSettle();
    expect(commands, ['check', 'download']);
    expect(find.textContaining('requested'), findsOneWidget);
    expect(find.text('Request download'), findsNothing);
    support = 'pending';
    await tap(tester, 'Check again');
    expect(find.textContaining('pending'), findsOneWidget);
    expect(find.text('Request download'), findsNothing);
    support = 'installed';
    await tap(tester, 'Check again');
    expect(find.textContaining('installed'), findsOneWidget);
    expect(find.text('Request download'), findsNothing);
    await tap(tester, 'Close');
    expect(commands.last, 'close');
    expect(microphone, isEmpty);
    expect(saved, 42);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'stop listening first, fall back to instructions and keep the tally',
    (tester) async {
      await open(tester);
      tester.view.physicalSize = const Size(568, 320);
      await tester.pumpAndSettle();
      support = 'unknown';
      await tap(tester, 'Start listening');
      await tap(tester, 'Speech settings');
      expect(microphone, ['start', 'stop']);
      expect(find.text('Request download'), findsNothing);
      await tap(tester, 'Android voice settings');
      expect(find.textContaining('search'), findsOneWidget);
      expect(commands, ['check', 'open']);
      await tap(tester, 'Close');
      expect(find.text('Start listening'), findsOneWidget);
      expect(saved, 42);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'a recheck brings the status back into view at large text sizes',
    (tester) async {
      await open(tester);
      tester.platformDispatcher.textScaleFactorTestValue = 2;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await tester.pumpAndSettle();
      await tap(tester, 'Speech settings');
      await tap(tester, 'Android voice settings');
      support = 'installed';
      await tap(tester, 'Check again');
      final status = tester.getRect(find.textContaining('installed'));
      expect(status.top, greaterThanOrEqualTo(0));
      expect(status.top, lessThan(568));
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('closing a pending check discards late status', (tester) async {
    await open(tester);
    response = Completer<String>();
    await tap(tester, 'Speech settings');
    await tap(tester, 'Close');
    response!.complete('available');
    response = null;
    await tester.pumpAndSettle();
    expect(commands, ['check', 'close']);
    expect(find.text('Request download'), findsNothing);
    expect(saved, 42);
    expect(tester.takeException(), isNull);
  });
}
