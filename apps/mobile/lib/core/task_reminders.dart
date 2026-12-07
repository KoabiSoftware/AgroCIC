import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:timezone/data/latest.dart' as zones;
import 'package:timezone/timezone.dart' as tz;

import 'models.dart';

Iterable<tz.TZDateTime> taskReminderTimes(
  DateTime due,
  tz.Location lima,
  int intervalHours,
  int total,
) sync* {
  final local = tz.TZDateTime.from(due, lima);
  final midnight = tz.TZDateTime(lima, local.year, local.month, local.day);
  for (var index = 0; index < total; index++) {
    yield midnight.add(Duration(hours: intervalHours * index));
  }
}

class TaskReminders {
  static final instance = TaskReminders();
  static const qaPreviewEnabled = bool.fromEnvironment('AGROCIC_QA_REMINDERS');
  final _plugin = FlutterLocalNotificationsPlugin();
  final deepLink = ValueNotifier<Json?>(null);
  Future<void> _work = Future.value();
  bool ready = false;

  Future<void> initialize() async {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return;
    try {
      zones.initializeTimeZones();
      await _plugin.initialize(
        const InitializationSettings(
          android: AndroidInitializationSettings('@mipmap/ic_launcher'),
        ),
        onDidReceiveNotificationResponse:
            (response) => deepLink.value = _decode(response.payload),
      );
      ready = true;
      final launch = await _plugin.getNotificationAppLaunchDetails();
      if (launch?.didNotificationLaunchApp == true) {
        deepLink.value = _decode(launch?.notificationResponse?.payload);
      }
    } catch (_) {
      ready = false;
    }
  }

  Future<bool> requestPermission() async {
    if (!ready) return false;
    final android =
        _plugin
            .resolvePlatformSpecificImplementation<
              AndroidFlutterLocalNotificationsPlugin
            >();
    final allowed = await android?.requestNotificationsPermission() ?? false;
    if (allowed && await android?.canScheduleExactNotifications() == false) {
      await android?.requestExactAlarmsPermission();
    }
    return allowed;
  }

  Json? _decode(String? raw) {
    try {
      return raw == null ? null : asJson(jsonDecode(raw));
    } catch (_) {
      return null;
    }
  }

  Future<void> _serial(Future<void> Function() action) {
    if (!ready) return Future.value();
    _work = _work.then((_) => action()).catchError((Object _) {
      /* Agenda remains usable without Android alarms. */
    });
    return _work;
  }

  Future<void> cancel(String userId, {String? taskId}) => _serial(() async {
    for (final pending in await _plugin.pendingNotificationRequests()) {
      final data = _decode(pending.payload);
      if (data?['user_id'] == userId &&
          (taskId == null || data?['task_id'] == taskId)) {
        await _plugin.cancel(pending.id);
      }
    }
  });

  Future<void> preview(String userId, Json task) => _serial(() async {
    if (!qaPreviewEnabled || !stringOf(task['title']).startsWith('QA ')) return;
    final taskKey = '${task['id']}';
    final current = await _plugin.pendingNotificationRequests();
    for (final item in current) {
      final payload = _decode(item.payload);
      if (payload?['qa_preview'] == true &&
          payload?['user_id'] == userId &&
          payload?['task_id'] == taskKey) {
        await _plugin.cancel(item.id);
      }
    }
    final android =
        _plugin
            .resolvePlatformSpecificImplementation<
              AndroidFlutterLocalNotificationsPlugin
            >();
    final useExact = await android?.canScheduleExactNotifications() ?? false;
    final now = tz.TZDateTime.now(tz.getLocation('America/Lima'));
    for (final (index, seconds) in [15, 195].indexed) {
      final when = now.add(Duration(seconds: seconds));
      final payload = jsonEncode({
        'user_id': userId,
        'task_id': taskKey,
        'crop_id': task['crop_id'],
        'when': when.millisecondsSinceEpoch,
        'qa_preview': true,
      });
      await _schedule(
        2147483646 - index,
        stringOf(task['title']),
        when,
        payload,
        useExact,
      );
    }
  });

  Future<void> _schedule(
    int id,
    String title,
    tz.TZDateTime when,
    String data,
    bool useExact,
  ) => _plugin.zonedSchedule(
    id,
    title,
    'Hay una labor prevista en tu parcela.',
    when,
    const NotificationDetails(
      android: AndroidNotificationDetails('field_tasks', 'Labores programadas'),
    ),
    androidScheduleMode:
        useExact
            ? AndroidScheduleMode.exactAllowWhileIdle
            : AndroidScheduleMode.inexactAllowWhileIdle,
    payload: data,
  );

  Future<void> refresh({
    required String userId,
    required List<Json> tasks,
    required int intervalHours,
    required int total,
    required bool Function() isCurrent,
  }) => _serial(() async {
    if (!isCurrent()) return;
    final android =
        _plugin
            .resolvePlatformSpecificImplementation<
              AndroidFlutterLocalNotificationsPlugin
            >();
    final useExact = await android?.canScheduleExactNotifications() ?? false;
    final current = await _plugin.pendingNotificationRequests();
    final desired = <int, ({tz.TZDateTime when, String title, String data})>{};
    final lima = tz.getLocation('America/Lima');
    final now = DateTime.now();
    for (final task in tasks) {
      final due = DateTime.tryParse(stringOf(task['due_at']));
      if (due == null) continue;
      var index = 0;
      for (final time in taskReminderTimes(due, lima, intervalHours, total)) {
        final number = index++;
        if (!time.isAfter(now)) continue;
        final key = '$userId/${task['id']}/$number';
        var id = 2166136261;
        for (final code in key.codeUnits) {
          id = ((id ^ code) * 16777619) & 0x7fffffff;
        }
        desired[id] = (
          when: time,
          title: stringOf(task['title']),
          data: jsonEncode({
            'user_id': userId,
            'task_id': task['id'],
            'crop_id': task['crop_id'],
            'when': time.millisecondsSinceEpoch,
          }),
        );
      }
    }
    for (final pending in current) {
      final payload = _decode(pending.payload);
      if (payload?['user_id'] != userId ||
          (qaPreviewEnabled && payload?['qa_preview'] == true)) {
        continue;
      }
      final item = desired[pending.id];
      if (item != null &&
          item.data == pending.payload &&
          item.title == pending.title) {
        desired.remove(pending.id);
        continue;
      }
      await _plugin.cancel(pending.id);
    }
    for (final entry in desired.entries) {
      if (!isCurrent()) return;
      final item = entry.value;
      await _schedule(entry.key, item.title, item.when, item.data, useExact);
    }
  });
}
