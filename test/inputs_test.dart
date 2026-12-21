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
      expect(spokenTotal(entry.key), entry.value, reason: entry.key);
    }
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
