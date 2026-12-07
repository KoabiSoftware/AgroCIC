import 'package:agrocic_mobile/core/task_reminders.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:timezone/data/latest.dart' as zones;
import 'package:timezone/timezone.dart' as tz;

void main() {
  test(
    'first reminder is at midnight in Lima, independently of the work hour',
    () {
      zones.initializeTimeZones();
      final scheduled =
          taskReminderTimes(
            DateTime.parse('2026-01-16T01:00:00Z'),
            tz.getLocation('America/Lima'),
            4,
            3,
          ).toList();
      expect(scheduled.first.toUtc(), DateTime.utc(2026, 1, 15, 5));
      expect(scheduled.map((time) => time.hour), [0, 4, 8]);
    },
  );
}
