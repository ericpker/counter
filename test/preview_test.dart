import 'dart:io';
import 'dart:ui' as ui;

import 'package:counter/main.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  if (Platform.environment['COUNTER_PREVIEWS'] != '1') return;

  testWidgets('render phone previews', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    await tester.runAsync(() async {
      final sdk = Platform.environment['FLUTTER_ROOT']!;
      final fonts = '$sdk/bin/cache/artifacts/material_fonts';
      final roboto = FontLoader('Roboto');
      for (final weight in ['Regular', 'Medium', 'Bold', 'Black']) {
        final bytes = File('$fonts/Roboto-$weight.ttf').readAsBytesSync();
        roboto.addFont(Future.value(ByteData.sublistView(bytes)));
      }
      await roboto.load();
      final icons = FontLoader('MaterialIcons');
      final bytes = File('$fonts/MaterialIcons-Regular.otf').readAsBytesSync();
      icons.addFont(Future.value(ByteData.sublistView(bytes)));
      await icons.load();
    });
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      const MethodChannel('counter/volume'),
      (call) async => call.arguments,
    );
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      const MethodChannel('counter/speech-settings'),
      (call) async => call.method == 'check' ? 'available' : null,
    );
    final key = GlobalKey();
    Future<void> capture(String name) async {
      await tester.pumpAndSettle();
      final boundary =
          key.currentContext!.findRenderObject() as RenderRepaintBoundary;
      await tester.runAsync(() async {
        final image = await boundary.toImage(pixelRatio: 2);
        final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
        Directory('build/previews').createSync(recursive: true);
        File('build/previews/$name.png')
            .writeAsBytesSync(bytes!.buffer.asUint8List());
        image.dispose();
      });
    }

    await tester.pumpWidget(
      RepaintBoundary(
        key: key,
        child: CounterApp(load: () async => 0, save: (_) async {}),
      ),
    );
    await capture('start');
    for (var i = 0; i < 42; i++) {
      await tester.tap(find.byIcon(Icons.add));
      await tester.pump();
    }
    await tester.tap(find.byType(Switch));
    await capture('count');
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    await tester.pumpAndSettle();
    await capture('night');
    await tester.tap(find.text('Reset'));
    await capture('reset');
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.light;
    await tester.tap(find.text('Sounds'));
    await capture('sounds');
    await tester.tap(find.text('Speech'));
    await capture('speech');
    await tester.tap(find.byTooltip('Speech settings'));
    await capture('speech-settings');
    await tester.tap(find.text('Close'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Tap'));
    await tester.pumpAndSettle();
    tester.view.physicalSize = const Size(780, 360);
    await capture('landscape');
  });
}
