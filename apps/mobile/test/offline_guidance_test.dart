import 'package:flutter_test/flutter_test.dart';
import 'package:agrocic_mobile/core/offline_guidance.dart';

void main() {
  test(
    'Local previews join observations and drop stale or superseded evidence',
    () {
      final now = DateTime.utc(2026, 12, 12);
      final config = {
        'offline': [
          {
            'id': 'a',
            'approved_at': '2026-11-01T00:00:00Z',
            'observation_window_days': 7,
            'observation_conditions': {'soil_condition': 'dry', 'vigor': 'low'},
          },
        ],
        'history': [
          {
            'at': '2026-12-10T00:00:00Z',
            'answers': {'vigor': 'low'},
          },
        ],
      };
      final dry = {
        'observed_at': '2026-12-11T00:00:00Z',
        'details': {'soil_condition': 'dry'},
      };
      expect(localSuggestions(config, [dry], now), hasLength(1));
      expect(
        localSuggestions(config, [dry], now.add(const Duration(days: 8))),
        isEmpty,
      );
      expect(
        localSuggestions(config, [
          dry,
          {
            'observed_at': '2026-12-12T00:00:00Z',
            'details': {'soil_condition': 'moist'},
          },
        ], now),
        isEmpty,
      );
    },
  );
}
