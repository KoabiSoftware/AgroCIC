import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:agrocic_mobile/core/theme.dart';

void main() {
  test('large surfaces are neutral black/charcoal, not green-tinted', () {
    for (final color in [
      AgroColors.background,
      AgroColors.surface,
      AgroColors.elevated,
      AgroColors.border,
    ]) {
      expect(color.r, color.g);
      expect(color.g, color.b);
    }
    final theme = agroTheme();
    expect(theme.scaffoldBackgroundColor, const Color(0xFF080808));
    expect(theme.colorScheme.surfaceTint, Colors.transparent);
    expect(theme.colorScheme.primary, AgroColors.lime);
    expect(
      theme.filledButtonTheme.style!.backgroundColor!.resolve({}),
      AgroColors.orange,
    );
  });
}
