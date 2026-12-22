import 'dart:convert';
import 'dart:io';

import 'package:counter/inputs.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  final fixtures = jsonDecode(
    File('test/inputs.json').readAsStringSync(),
  ) as Map<String, dynamic>;
  test('a spoken sequence sets the final number', () {
    for (final entry in (fixtures['speech'] as Map<String, dynamic>).entries) {
      final reading = CountSequence().read(entry.key);
      expect(reading?.last, entry.value, reason: entry.key);
      expect(reading?.warning, isNull, reason: entry.key);
    }
  });
  test('a jump, repeat or joined digit string needs a choice', () {
    for (final item in fixtures['review'] as List<dynamic>) {
      final sample = item as Map<String, dynamic>;
      final text = sample['text'] as String;
      final reading = CountSequence().read(text);
      expect(reading?.last, sample['last'], reason: text);
      expect(reading?.alternative, sample['alternative'], reason: text);
      expect(reading?.warning, contains(sample['notice']), reason: text);
    }
  });
  test('only accepted counts establish a run between clips', () {
    final sequence = CountSequence();
    sequence.read('28 29');
    expect(sequence.read('20 21')!.warning, isNull);
    sequence.accept(sequence.read('28')!, 28);
    expect(sequence.read('100')!.warning, isNull);
    sequence.accept(sequence.read('29')!, 29);
    final warning = sequence.read('20 21')!;
    expect(warning.alternative, 31);
    expect(sequence.read('30 31')!.warning, isNull);
    sequence.accept(warning, 31);
    expect(sequence.read('32')!.warning, isNull);
    sequence.clear();
    expect(sequence.read('20 21')!.warning, isNull);
  });
  for (final fixture in fixtures['sounds'] as List<dynamic>) {
    final sample = fixture as Map<String, dynamic>;
    test(sample['case'] as String, () {
      final gate = SoundGate();
      var count = 0;
      for (final item in sample['runs'] as List<dynamic>) {
        final run = item as List<dynamic>;
        for (var i = 0; i < (run[0] as int); i++) {
          if (gate.accept((run[1] as num).toDouble())) count++;
        }
      }
      expect(count, sample['count']);
    });
  }
}
