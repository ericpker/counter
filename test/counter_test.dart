import 'dart:async';

import 'package:counter/main.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

const channel = MethodChannel('counter/volume');

Future<void> fromAndroid(
  WidgetTester tester,
  String event, [
  int? delta,
]) async {
  final messenger = tester.binding.defaultBinaryMessenger;
  await messenger.handlePlatformMessage(
    channel.name,
    channel.codec.encodeMethodCall(MethodCall(event, delta)),
    (_) {},
  );
  await tester.pump();
}

void main() {
  late int saved;
  late bool capture;

  setUp(() {
    saved = 0;
    capture = false;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
          expect(call.method, 'setEnabled');
          return capture = call.arguments as bool;
        });
  });

  Future<void> open(
    WidgetTester tester, {
    Future<int> Function()? read,
    Future<void> Function(int)? write,
  }) async {
    await tester.pumpWidget(
      CounterApp(
        load: read ?? () async => saved,
        save:
            write ??
            (int n) async {
              saved = n;
            },
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> add(WidgetTester tester) async {
    await tester.tap(find.byIcon(Icons.add));
    await tester.pump();
  }

  testWidgets('tap changes the total and saves it', (tester) async {
    await open(tester);
    expect(find.text('0'), findsOneWidget);
    await add(tester);
    expect(find.text('1'), findsOneWidget);
    expect(saved, 1);
  });

  Future<void> switchMode(WidgetTester tester) async {
    await tester.tap(find.byType(Switch));
    await tester.pumpAndSettle();
  }

  testWidgets(
    'tens change tap and volume together, stop at zero and reset to ones on launch',
    (tester) async {
      saved = 6;
      await open(tester);
      await tester.tap(find.text('Tens'));
      await tester.pumpAndSettle();
      expect(saved, 6);
      await tester.tap(find.text('+10'));
      await tester.pumpAndSettle();
      expect(saved, 16);
      await switchMode(tester);
      await fromAndroid(tester, 'adjust', 1);
      expect(saved, 26);
      await tester.tap(find.text('Subtract ten'));
      await tester.pumpAndSettle();
      expect(saved, 16);
      await fromAndroid(tester, 'adjust', -1);
      expect(saved, 6);
      await fromAndroid(tester, 'adjust', -1);
      expect(saved, 0);
      await fromAndroid(tester, 'adjust', 1);
      await tester.pumpWidget(const SizedBox());
      await open(tester);
      expect(saved, 10);
      await add(tester);
      expect(saved, 11);
    },
  );

  testWidgets('adding tens cannot wrap the saved Android integer', (
    tester,
  ) async {
    saved = 0x7fffffffffffffff - 4;
    await open(tester);
    await tester.tap(find.text('Tens'));
    await tester.pumpAndSettle();
    await switchMode(tester);
    await fromAndroid(tester, 'adjust', 1);
    expect(saved, 0x7fffffffffffffff - 4);
    await fromAndroid(tester, 'adjust', -1);
    expect(saved, 0x7fffffffffffffff - 14);
    await tester.tap(find.text('+10'));
    await tester.pumpAndSettle();
    expect(saved, 0x7fffffffffffffff - 4);
  });

  testWidgets('touch and volume share a total, focus loss returns control', (
    tester,
  ) async {
    await open(tester);
    await fromAndroid(tester, 'adjust', 1);
    expect(saved, 0);
    await add(tester);
    await add(tester);
    await switchMode(tester);
    expect(capture, isTrue);
    await fromAndroid(tester, 'adjust', 1);
    expect(find.text('3'), findsOneWidget);
    await fromAndroid(tester, 'adjust', 1);
    await fromAndroid(tester, 'adjust', 1);
    await fromAndroid(tester, 'adjust', -1);
    expect(saved, 4);
    await fromAndroid(tester, 'adjust', 3);
    await fromAndroid(tester, 'disarmed');
    expect(tester.widget<Switch>(find.byType(Switch)).value, isFalse);
    await fromAndroid(tester, 'adjust', 1);
    expect(find.text('4'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    await open(tester);
    expect(find.text('4'), findsOneWidget);
    expect(tester.widget<Switch>(find.byType(Switch)).value, isFalse);
    await switchMode(tester);
    await switchMode(tester);
    expect(capture, isFalse);
    await fromAndroid(tester, 'adjust', 1);
    expect(saved, 4);
  });

  testWidgets('volume counting pauses while speech settings cover the tally', (
    tester,
  ) async {
    await open(tester);
    await switchMode(tester);
    await fromAndroid(tester, 'adjust', 1);
    expect(saved, 1);
    await tester.ensureVisible(find.text('Speech'));
    await tester.tap(find.text('Speech'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Speech settings'));
    await tester.pumpAndSettle();
    expect(find.text('Speech settings'), findsOneWidget);
    await fromAndroid(tester, 'adjust', 1);
    expect(saved, 1);
    await tester.tap(find.text('Close'));
    await tester.pumpAndSettle();
    await fromAndroid(tester, 'adjust', 1);
    expect(saved, 2);
  });

  testWidgets('adjustment stops at zero and grows again', (tester) async {
    await open(tester);
    final subtract = find.text('Subtract one');
    await tester.tap(subtract);
    await switchMode(tester);
    await fromAndroid(tester, 'adjust', -1);
    expect(find.text('0'), findsOneWidget);
    await add(tester);
    await tester.pumpAndSettle();
    await tester.tap(subtract);
    await tester.pump();
    expect(saved, 0);
    await fromAndroid(tester, 'adjust', 1);
    expect(saved, 1);
  });

  testWidgets(
    'reset protects the count until confirmed and ignores hidden input',
    (tester) async {
      saved = 16;
      await open(tester);
      await switchMode(tester);
      await tester.tap(find.text('Reset'));
      await tester.pumpAndSettle();
      await fromAndroid(tester, 'adjust', 1);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(find.text('16'), findsOneWidget);
      expect(saved, 16);
      await tester.tap(find.text('Reset'));
      await tester.pumpAndSettle();
      await tester.tap(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.text('Reset'),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('0'), findsOneWidget);
      expect(saved, 0);
      await tester.tap(find.text('Reset'));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing);
    },
  );

  testWidgets('failed read requires retry before counting', (tester) async {
    var failed = true;
    saved = 42;
    await open(
      tester,
      read: () async {
        if (failed) throw Exception('test read failure');
        return saved;
      },
    );
    expect(find.byIcon(Icons.add), findsNothing);
    expect(saved, 42);
    failed = false;
    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();
    expect(find.text('42'), findsOneWidget);
    await add(tester);
    expect(saved, 43);
  });

  testWidgets('a slow write cannot overwrite later taps', (tester) async {
    final first = Completer<void>();
    final writes = <int>[];
    await open(
      tester,
      write: (n) async {
        writes.add(n);
        if (n == 1) await first.future;
        saved = n;
      },
    );
    for (var i = 0; i < 6; i++) {
      await add(tester);
    }
    expect(writes, [1]);
    expect(find.text('6'), findsOneWidget);
    first.complete();
    await tester.pumpAndSettle();
    expect(writes, [1, 6]);
    expect(saved, 6);
  });

  testWidgets('failed save keeps the tally for a retry', (tester) async {
    var failed = true;
    await open(
      tester,
      write: (n) async {
        if (failed) throw Exception('test write failure');
        saved = n;
      },
    );
    await add(tester);
    await tester.pumpAndSettle();
    expect(find.text('1'), findsOneWidget);
    expect(saved, 0);
    failed = false;
    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();
    expect(find.text('Retry'), findsNothing);
    expect(saved, 1);
  });

  testWidgets('unavailable side keys leave touch working', (tester) async {
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      channel,
      null,
    );
    await open(tester);
    await switchMode(tester);
    expect(tester.widget<Switch>(find.byType(Switch)).value, isFalse);
    await add(tester);
    expect(saved, 1);
  });

  testWidgets('large totals, compact windows, rotation and large text', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    saved = 999999999;
    tester.view.physicalSize = const Size(320, 540);
    await open(tester);
    for (final size in const [Size(320, 540), Size(650, 320), Size(390, 844)]) {
      tester.view.physicalSize = size;
      tester.platformDispatcher.textScaleFactorTestValue = 2;
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.ensureVisible(find.byIcon(Icons.add));
      await add(tester);
      await tester.ensureVisible(find.byType(Switch));
      await switchMode(tester);
      expect(tester.takeException(), isNull);
    }
    expect(saved, 1000000002);
  });
}
