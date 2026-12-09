import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:agrocic_mobile/core/app_state.dart';
import 'package:agrocic_mobile/core/theme.dart';
import 'package:agrocic_mobile/screens/home.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  for (final width in [320.0, 390.0, 600.0]) {
    testWidgets('farmer home fits ${width.toInt()}px without overflow', (
      tester,
    ) async {
      tester.view.physicalSize = Size(width, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final state = AppState(
        SupabaseClient(
          'http://localhost:54321',
          'test-key',
          authOptions: const AuthClientOptions(autoRefreshToken: false),
        ),
        prefs,
      );
      state.loading = false;
      state.profile = {'full_name': 'Ana Torres'};
      state.crops = [
        {
          'id': 'crop-a',
          'name': 'Key cacao',
          'location_label': 'Trujillo',
          'stage': 'unknown',
          'area_ha': 1.2,
          'crop_type': {
            'name': 'Cacao',
            'slug': 'cacao',
            'image': 'cacao.webp',
          },
        },
      ];
      state.selectedCropId = 'crop-a';
      state.summary = {
        'information': {
          'completed': 3,
          'total': 5,
          'missing': ['stage', 'planted_at'],
        },
        'tasks': [],
      };
      state.progress = {
        'points': 10,
        'completed_challenges': 1,
        'total_challenges': 4,
        'badges': [],
      };
      await tester.pumpWidget(
        ChangeNotifierProvider.value(
          value: state,
          child: MaterialApp(theme: agroTheme(), home: const AppShell()),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Key cacao'), findsOneWidget);
      expect(find.text('Agregar parcela'), findsOneWidget);
      expect(find.text('Completar ficha'), findsOneWidget);
      await tester.scrollUntilVisible(
        find.text('Ficha del cultivo'),
        180,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Ficha del cultivo'), findsOneWidget);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
      state.dispose();
    });
  }
}
