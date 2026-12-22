import 'dart:convert';
import 'dart:io';

import 'package:counter/english.dart';
import 'package:counter/inputs.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  final fixtures = jsonDecode(
    File('test/inputs.json').readAsStringSync(),
  ) as Map<String, dynamic>;
  test('English keeps every number in order and marks ambiguous runs', () {
    for (final item in fixtures['parserExamples'] as List<dynamic>) {
      final sample = item as Map<String, dynamic>;
      final text = sample['text'] as String;
      final parsed = parseEnglish(text)!;
      expect(parsed.values, sample['values'], reason: text);
      final split = parsed.split;
      expect(
        split == null
            ? null
            : {
                'source': split.source,
                'last': split.last,
                'digits': split.digits,
              },
        sample['split'],
        reason: text,
      );
    }
  });
  test('a spoken sequence sets the final number', () {
    for (final entry in (fixtures['speech'] as Map<String, dynamic>).entries) {
      final reading = CountSequence(parseEnglish).read(entry.key);
      expect(reading?.last, entry.value, reason: entry.key);
      expect(reading?.warning, isNull, reason: entry.key);
    }
  });
  test('a jump, repeat or joined digit string needs a choice', () {
    for (final item in fixtures['review'] as List<dynamic>) {
      final sample = item as Map<String, dynamic>;
      final text = sample['text'] as String;
      final reading = CountSequence(parseEnglish).read(text);
      expect(reading?.last, sample['last'], reason: text);
      expect(reading?.alternative, sample['alternative'], reason: text);
      expect(reading?.warning, contains(sample['notice']), reason: text);
    }
  });
  test('only accepted counts establish a run between clips', () {
    final sequence = CountSequence(parseEnglish);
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
  test('tens check the interval without scaling spoken numbers', () {
    final sequence = CountSequence(parseEnglish);
    expect(sequence.step, 1);
    sequence.step = 10;
    for (final item in fixtures['tens'] as List<dynamic>) {
      final sample = item as Map<String, dynamic>;
      final text = sample['text'] as String;
      final reading = sequence.read(text)!;
      expect(reading.last, sample['last'], reason: text);
      expect(reading.alternative, sample['alternative'], reason: text);
      final notice = sample['notice'];
      expect(
        reading.warning,
        notice == null ? isNull : contains(notice),
        reason: text,
      );
    }
  });
  test('tens continue across clips until the step changes', () {
    final sequence = CountSequence(parseEnglish)..step = 10;
    sequence.accept(sequence.read('90')!, 90);
    sequence.accept(sequence.read('100')!, 100);
    sequence.step = 10;
    expect(sequence.read('110 120')!.warning, isNull);
    final jump = sequence.read('120 130')!;
    expect(jump.alternative, 120);
    sequence.accept(jump, 120);
    expect(sequence.read('130')!.warning, isNull);
    expect(() => sequence.step = 2, throwsArgumentError);
    expect(sequence.read('140')!.alternative, 130);
    sequence.step = 1;
    expect(sequence.read('1 2')!.warning, isNull);
    sequence.accept(sequence.read('1 2')!, 2);
    sequence.step = 10;
    expect(sequence.read('10 20')!.warning, isNull);
  });
  test('additions preview every term or reject the whole phrase', () {
    final sequence = CountSequence(
      parseEnglish,
      parseAddition: parseEnglishAddition,
    );
    for (final step in [1, 10]) {
      sequence.step = step;
      for (final item in fixtures['additions'] as List<dynamic>) {
        final sample = item as Map<String, dynamic>;
        final text = sample['text'] as String;
        final reading = sequence.read(text, sample['total'] as int);
        if (sample['last'] == null) {
          expect(reading, isNull, reason: text);
          continue;
        }
        expect(reading?.last, sample['last'], reason: text);
        expect(reading!.calculation, sample['calculation'], reason: text);
        expect(reading.warning, isNull, reason: text);
        expect(reading.alternative, isNull, reason: text);
      }
    }
  });
  test('only accepting an addition ends the previous run', () {
    expect(CountSequence(parseEnglish).read('add 6', 20), isNull);
    final sequence = CountSequence(
      parseEnglish,
      parseAddition: parseEnglishAddition,
    );
    final run = sequence.read('19 20')!;
    expect(run.calculation, isNull);
    sequence.accept(run, 20);
    final proposal = sequence.read('add six', 20)!;
    expect(proposal.calculation, '20 + 6 = 26');
    expect(sequence.read('32')!.alternative, 21);
    sequence.accept(proposal, 26);
    expect(sequence.read('32')!.warning, isNull);
  });
  test('only an expected next number resolves a split automatically', () {
    final sequence = CountSequence(parseEnglish);
    sequence.accept(sequence.read('121 122')!, 122);
    expect(sequence.read('123')!.warning, isNull);
    sequence.clear();
    final split = sequence.read('123')!;
    expect(split.alternative, 3);
    sequence.accept(split, 3);
    expect(sequence.read('4')!.warning, isNull);
    expect(sequence.read('5')!.alternative, 4);
  });
  test('the parser gets the original text without English fallback', () {
    final notation = fixtures['testNotation'] as Map<String, dynamic>;
    final sequence = CountSequence((text) {
      final values = notation[text] as List<dynamic>?;
      return values == null ? null : (values: values.cast<int>(), split: null);
    });
    final start = sequence.read('２８・２９…')!;
    expect(start.last, 29);
    sequence.accept(start, 29);
    for (final invalid in ['thirty', 'empty', 'too low', 'too high']) {
      expect(sequence.read(invalid), isNull, reason: invalid);
    }
    final warning = sequence.read('２０・２１')!;
    expect(warning.last, 21);
    expect(warning.alternative, 31);
    expect(warning.warning, contains('expected 30 but got 20'));
    sequence.accept(warning, 31);
    expect(sequence.read('３２')!.warning, isNull);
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
