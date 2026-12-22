import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

const audio = MethodChannel('counter/recording');
const keys = MethodChannel('counter/volume');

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
