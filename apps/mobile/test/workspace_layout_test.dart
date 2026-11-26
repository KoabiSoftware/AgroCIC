import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:agrocic_mobile/core/api.dart';
import 'package:agrocic_mobile/core/app_state.dart';
import 'package:agrocic_mobile/core/theme.dart';
import 'package:agrocic_mobile/screens/crops.dart';
import 'package:agrocic_mobile/screens/home.dart';
import 'package:agrocic_mobile/screens/profile.dart';
import 'package:agrocic_mobile/screens/progress.dart';

// Isolated layout fixtures; never used as application sessions or real records.
class CatalogApi extends Api {
  CatalogApi(super.auth);
  @override
  Future<dynamic> get(String path) async =>
      path == '/catalog/crop-types'
          ? [
            {'id': 'type-cacao', 'name': 'Cacao', 'slug': 'cacao'},
            {'id': 'type-cafe', 'name': 'Café', 'slug': 'cafe'},
            {'id': 'type-maiz', 'name': 'Maíz', 'slug': 'maiz'},
            {'id': 'type-other', 'name': 'Otro cultivo', 'slug': 'otro'},
          ]
          : {};
}

void main() {
  for (final width in [320.0, 390.0, 600.0]) {
    testWidgets('workspace layouts fit ${width.toInt()}px with enlarged text', (
      tester,
    ) async {
      tester.view.physicalSize = Size(width, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      SharedPreferences.setMockInitialValues({});
      final client =
          (await tester.runAsync(
            () async => SupabaseClient(
              'http://localhost:54321',
              'test-key',
              authOptions: const AuthClientOptions(autoRefreshToken: false),
            ),
          ))!;
      final state = AppState(
        client,
        await SharedPreferences.getInstance(),
        apiOverride: CatalogApi(client.auth),
      );
      state.loading = false;
      state.profile = {'full_name': 'Ana Torres Fernández', 'role': 'farmer'};
      state.crops = [
        for (var i = 0; i < 3; i++)
          {
            'id': 'crop-$i',
            'name': 'Parcela de cacao del norte $i',
            'location_label': 'San Martín, Perú',
            'area_ha': 1.2,
            'crop_type': {'name': 'Cacao', 'slug': 'cacao'},
          },
      ];
      state.selectedCropId = 'crop-0';
      state.progress = {
        'points': 10,
        'completed_challenges': 1,
        'total_challenges': 4,
        'challenges': [
          {
            'id': 'first_report',
            'title': 'Tu primer reporte',
            'description': 'Registra lo que observas en tu cultivo.',
            'points': 10,
            'completed': false,
          },
        ],
        'badges': [
          {'id': 'first_steps', 'title': 'Primeros pasos', 'earned': true},
        ],
      };
      for (final scale in [1.0, 1.4]) {
        for (final screen in <Widget>[
          const AppShell(),
          const CropListPage(),
          const CropWizardPage(),
          const Scaffold(body: ProfileTab()),
          const Scaffold(body: ProgressTab()),
          const ChallengesPage(),
          const RecognitionPage(badge: {'title': 'Primeros pasos'}),
        ]) {
          await tester.pumpWidget(
            ChangeNotifierProvider.value(
              value: state,
              child: MaterialApp(
                theme: agroTheme(),
                builder:
                    (context, child) => MediaQuery(
                      data: MediaQuery.of(
                        context,
                      ).copyWith(textScaler: TextScaler.linear(scale)),
                      child: child!,
                    ),
                home: screen,
              ),
            ),
          );
          await tester.pumpAndSettle();
          final failure = tester.takeException();
          expect(
            failure,
            isNull,
            reason: '${screen.runtimeType}, width=$width, scale=$scale',
          );
          final scroll = find.byType(Scrollable).first;
          for (var i = 0; i < 5; i++) {
            await tester.drag(scroll, const Offset(0, -500));
            await tester.pumpAndSettle();
            expect(
              tester.takeException(),
              isNull,
              reason:
                  'Scrolled ${screen.runtimeType}, width=$width, scale=$scale',
            );
          }
          await tester.pumpWidget(const SizedBox.shrink());
        }
      }
      state.dispose();
      await tester.runAsync(() => client.dispose());
    });
  }
}
