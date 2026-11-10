import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:agrocic_mobile/main.dart';

void main() {
  testWidgets('missing configuration presents setup without a fake session', (
    tester,
  ) async {
    await tester.pumpWidget(const AgroApp());
    await tester.pumpAndSettle();
    expect(find.text('Conecta tu AgroCIC'), findsOneWidget);
    expect(find.byType(NavigationBar), findsNothing);
    expect(find.text('Iniciar sesión'), findsNothing);
  });
}
