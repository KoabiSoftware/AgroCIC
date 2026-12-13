import 'models.dart';

/// A local suggestion never creates a second server task or estimates a dose.
List<Json> localSuggestions(Json guidance, List<Json> pending, DateTime now) {
  final reports = [
    for (final item in pending)
      {'at': item['observed_at'], 'answers': item['details']},
    ...asList(guidance['history']),
  ];
  DateTime? time(Json record) => DateTime.tryParse(stringOf(record['at']));
  reports.removeWhere((r) => time(r) == null || time(r)!.isAfter(now));
  reports.sort((a, b) => time(b)!.compareTo(time(a)!));
  return asList(guidance['offline']).where((rule) {
    final inputs = asJson(rule['observation_conditions']);
    final approved = DateTime.tryParse(stringOf(rule['approved_at']));
    if (approved == null ||
        inputs.isEmpty ||
        !pending.any(
          (item) => inputs.keys.any(asJson(item['details']).containsKey),
        )) {
      return false;
    }
    final start = now.subtract(
      Duration(days: rule['observation_window_days'] as int? ?? 1),
    );
    return inputs.entries.every((entry) {
      final last =
          reports
              .where(
                (report) => asJson(report['answers']).containsKey(entry.key),
              )
              .firstOrNull;
      if (last == null ||
          time(last)!.isBefore(start) ||
          time(last)!.isBefore(approved)) {
        return false;
      }
      return asJson(last['answers'])[entry.key] == entry.value;
    });
  }).toList();
}
