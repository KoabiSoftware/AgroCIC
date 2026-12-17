import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:agrocic_mobile/core/app_state.dart';
import 'package:agrocic_mobile/core/theme.dart';
import 'package:agrocic_mobile/screens/home.dart';
import 'package:agrocic_mobile/widgets/parcel_banner.dart';

class _HomeState extends AppState {
  _HomeState(super.client, super.prefs);

  @override
  Future<dynamic> downloaded(String path, {Object? offlineDefault}) async {
    if (!path.contains('/weather?')) {
      return super.downloaded(path, offlineDefault: offlineDefault);
    }
    return {
      'fetched_at': DateTime.now().toUtc().toIso8601String(),
      'current': {
        'temperature_2m': 23.5,
        'precipitation': 0,
        'wind_speed_10m': 11.7,
        'relative_humidity_2m': 72,
      },
    };
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  for (final width in [320.0, 390.0, 600.0, 1024.0]) {
    testWidgets('farmer home fits ${width.toInt()}px without overflow', (
      tester,
    ) async {
      tester.view.physicalSize = Size(width, 844);
      tester.view.devicePixelRatio = 1;
      final bottomInset = width == 390 ? 24.0 : 0.0;
      tester.view.padding = FakeViewPadding(bottom: bottomInset);
      addTearDown(tester.view.resetPadding);
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final state = _HomeState(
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
          'latitude': -8.11,
          'longitude': -79.03,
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
        ChangeNotifierProvider<AppState>.value(
          value: state,
          child: MaterialApp(theme: agroTheme(), home: const AppShell()),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        find.descendant(
          of: find.byType(ParcelBanner).first,
          matching: find.text('Key cacao'),
        ),
        findsOneWidget,
      );
      expect(find.text('Agregar parcela'), findsOneWidget);
      expect(find.text('Completar ficha'), findsOneWidget);
      final compact = width < 640;
      final link = find.text(
        compact ? 'Labores del cultivo' : 'Ficha del cultivo',
      );
      if (compact) {
        expect(find.text('Hola, Ana'), findsOneWidget);
        expect(find.text('23.5 °C'), findsOneWidget);
        expect(find.text('11.7 km/h'), findsOneWidget);
        expect(
          tester.getTopLeft(find.byType(ParcelWeatherCard)).dy,
          lessThan(tester.getTopLeft(find.text('¿Qué observaste hoy?')).dy),
        );
        expect(find.text('Próximas tareas'), findsNothing);
      }
      await tester.scrollUntilVisible(
        link,
        180,
        scrollable:
            find
                .ancestor(
                  of: find.byType(ParcelBanner).first,
                  matching: find.byType(Scrollable),
                )
                .first,
      );
      expect(link, findsOneWidget);
      if (compact) {
        expect(find.text('Guías de campo'), findsNothing);
        expect(find.text('Plagas y enfermedades'), findsOneWidget);
        expect(find.text('Deficiencias de nutrientes'), findsOneWidget);
        expect(find.byTooltip('Buscar guías'), findsOneWidget);
        expect(find.byTooltip('Guías favoritas'), findsOneWidget);
        final bar = find.byType(NavigationBar);
        final bounds = tester.getRect(bar);
        expect(bounds.left, greaterThan(0));
        expect(width - bounds.right, closeTo(bounds.left, .01));
        expect(844 - bottomInset - bounds.bottom, greaterThanOrEqualTo(10));
        expect(
          find.ancestor(
            of: bar,
            matching: find.byWidgetPredicate(
              (widget) => widget is Material && widget.shape is StadiumBorder,
            ),
          ),
          findsOneWidget,
        );
        final list =
            find
                .descendant(
                  of: find.byType(HomeTab),
                  matching: find.byType(ListView),
                )
                .first;
        await tester.drag(list, const Offset(0, -600));
        await tester.pumpAndSettle();
        expect(tester.getRect(bar), bounds);
        expect(tester.getBottomLeft(link).dy, lessThan(bounds.top));
        expect(link.hitTestable(), findsOneWidget);
      }
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
      state.dispose();
    });
  }
}
