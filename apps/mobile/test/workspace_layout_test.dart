import 'dart:async';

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
import 'package:agrocic_mobile/screens/parcel_services.dart';
import 'package:agrocic_mobile/screens/progress.dart';
import 'package:agrocic_mobile/screens/learning.dart';
import 'package:agrocic_mobile/screens/reports.dart';
import 'package:agrocic_mobile/screens/work.dart';

// Isolated layout fixtures; never used as application sessions or real records.
class CatalogApi extends Api {
  CatalogApi(super.auth);
  @override
  Future<dynamic> get(String path) async => switch (path.split('?').first) {
    '/catalog/crop-types' => [
      {'id': 'type-cacao', 'name': 'Cacao', 'slug': 'cacao'},
      {'id': 'type-cafe', 'name': 'Café', 'slug': 'cafe'},
      {'id': 'type-maiz', 'name': 'Maíz', 'slug': 'maiz'},
      {'id': 'type-other', 'name': 'Otro cultivo', 'slug': 'otro'},
    ],
    '/crops/crop-0/weather' => {
      'current': {
        'temperature_2m': 25,
        'relative_humidity_2m': 78,
        'precipitation': 0,
        'wind_speed_10m': 11,
      },
    },
    '/library' => [
      {
        'id': 'guide-early',
        'category': 'disease',
        'title': 'Ficha de prueba en crecimiento',
        'classification': 'Ficha revisada',
        'stages': ['growing', 'productive'],
        'source': 'Fixture',
      },
      {
        'id': 'guide-late',
        'category': 'pest',
        'title': 'Ficha de prueba en producción',
        'classification': 'Ficha revisada',
        'stages': ['productive'],
        'source': 'Fixture',
      },
      {
        'id': 'guide-any',
        'category': 'work',
        'title': 'Ficha general de prueba',
        'source': 'Fixture',
      },
    ],
    _ => {},
  };
}

class LayoutAppState extends AppState {
  LayoutAppState(super.client, super.prefs, {super.apiOverride});

  @override
  String get userId => 'isolated-layout-user';
}

class DelayedAgendaApi extends CatalogApi {
  DelayedAgendaApi(super.auth);
  final agenda = Completer<Object>();

  @override
  Future<dynamic> get(String path) {
    if (path == '/crops/crop-0/agenda') return agenda.future;
    if (path == '/crops/crop-0/plans') return Future.value([]);
    return super.get(path);
  }
}

class RefreshApi extends CatalogApi {
  RefreshApi(super.auth);
  final calls = <String>[];
  @override
  Future<dynamic> get(String path) async {
    calls.add(path.split('?').first);
    return super.get(path);
  }
}

class RefreshFixture extends LayoutAppState {
  RefreshFixture(super.client, super.prefs, {super.apiOverride});
  int count = 0;
  @override
  Future<void> refresh() async {
    count++;
  }
}

void main() {
  testWidgets(
    'One navigation bar stays on the main tabs and is covered by detail routes and global refresh',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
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
      final api = RefreshApi(client.auth);
      final state =
          RefreshFixture(
              client,
              await SharedPreferences.getInstance(),
              apiOverride: api,
            )
            ..loading = false
            ..profile = {'full_name': 'Ana'}
            ..crops = [
              {
                'id': 'crop-0',
                'name': 'Parcela',
                'latitude': -8.1,
                'longitude': -79.0,
              },
            ]
            ..selectedCropId = 'crop-0';
      await tester.pumpWidget(
        ChangeNotifierProvider<AppState>.value(
          value: state,
          child: MaterialApp(theme: agroTheme(), home: const AppShell()),
        ),
      );
      await tester.pumpAndSettle();
      final header = tester.widget<AppBar>(find.byType(AppBar));
      final bar = find.byType(NavigationBar);
      final original = tester.element(bar);
      final bounds = tester.getRect(bar);
      void checkBar(int index) {
        expect(bar, findsOneWidget);
        expect(tester.element(bar), same(original));
        expect(tester.getRect(bar), bounds);
        expect(tester.widget<NavigationBar>(bar).selectedIndex, index);
      }

      Future<void> changeTab(String name) async {
        await tester.tap(find.descendant(of: bar, matching: find.text(name)));
        await tester.pumpAndSettle();
      }

      for (final (name, index) in [
        ('Aplicar', 1),
        ('Progreso', 2),
        ('Perfil', 3),
        ('Inicio', 0),
      ]) {
        await changeTab(name);
        checkBar(index);
        expect(tester.widget<AppBar>(find.byType(AppBar)), same(header));
      }
      await tester.ensureVisible(find.text('Guías de campo'));
      await tester.pumpAndSettle();
      final beforePush = tester.widget<NavigationBar>(bar);
      final position = tester.getTopLeft(find.text('Guías de campo'));
      await tester.tap(find.text('Guías de campo'));
      await tester.pumpAndSettle();
      expect(bar, findsNothing);
      expect(find.byType(BackButton), findsOneWidget);
      expect(
        tester.element(find.byType(NavigationBar, skipOffstage: false)),
        same(original),
      );
      api.calls.clear();
      await tester.drag(
        find.text('Plagas y enfermedades'),
        const Offset(0, 350),
      );
      await tester.pumpAndSettle();
      expect(state.count, 1);
      expect(
        api.calls,
        containsAll([
          '/library',
          '/notifications',
          '/learning/courses',
          '/crops/crop-0/weather',
          '/crops/crop-0/reports',
          '/crops/crop-0/plans',
          '/crops/crop-0/agenda',
        ]),
      );
      state.updateGuide('guide-any', {'favorite': true});
      await tester.tap(find.byTooltip('Ver favoritas'));
      await tester.pumpAndSettle();
      expect(find.text('Ficha general de prueba'), findsOneWidget);
      expect(find.text('Ficha de prueba en crecimiento'), findsNothing);
      expect(bar, findsNothing);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text('Plagas y enfermedades'), findsOneWidget);
      expect(bar, findsNothing);
      await tester.pageBack();
      await tester.pumpAndSettle();
      checkBar(0);
      expect(tester.widget<NavigationBar>(bar), same(beforePush));
      expect(tester.getTopLeft(find.text('Guías de campo')), position);
      await changeTab('Perfil');
      checkBar(3);
      await tester.tap(find.byTooltip('Notificaciones'));
      await tester.pumpAndSettle();
      expect(find.text('Tus notificaciones'), findsOneWidget);
      expect(bar, findsNothing);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text('Editar perfil'), findsOneWidget);
      checkBar(3);
      await tester.pumpWidget(const SizedBox.shrink());
      state.dispose();
      await tester.runAsync(() => client.dispose());
    },
  );
  testWidgets(
    'Apply displays its local agenda during refresh and across tab switches',
    (tester) async {
      tester.view.physicalSize = const Size(1024, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      SharedPreferences.setMockInitialValues({
        'agrocic.download.isolated-layout-user./crops/crop-0/agenda':
            '{"tasks":[{"id":"saved-task","title":"Revisar parcela guardada","status":"pending","category":"observation"}]}',
        'agrocic.download.isolated-layout-user./crops/crop-0/plans': '[]',
      });
      final client = SupabaseClient(
        'http://localhost:54321',
        'test-key',
        authOptions: const AuthClientOptions(autoRefreshToken: false),
      );
      final api = DelayedAgendaApi(client.auth);
      final state =
          LayoutAppState(
              client,
              await SharedPreferences.getInstance(),
              apiOverride: api,
            )
            ..loading = false
            ..profile = {'role': 'farmer'}
            ..crops = [
              {'id': 'crop-0', 'name': 'Parcela guardada'},
            ]
            ..selectedCropId = 'crop-0';
      await tester.pumpWidget(
        ChangeNotifierProvider<AppState>.value(
          value: state,
          child: MaterialApp(theme: agroTheme(), home: const AppShell()),
        ),
      );
      Future<void> switchTo(String label) async {
        await tester.tap(
          find.descendant(
            of: find.byType(NavigationRail),
            matching: find.text(label),
          ),
        );
        await tester.pumpAndSettle();
      }

      await switchTo('Aplicar');
      expect(find.text('Revisar parcela guardada'), findsOneWidget);
      expect(find.text('Cargando…'), findsNothing);
      await switchTo('Inicio');
      await switchTo('Aplicar');
      expect(find.text('Revisar parcela guardada'), findsOneWidget);
      api.agenda.complete({
        'tasks': [
          {
            'id': 'fresh-task',
            'title': 'Revisar parcela actualizada',
            'status': 'pending',
            'category': 'observation',
          },
        ],
      });
      await tester.pumpAndSettle();
      expect(find.text('Revisar parcela actualizada'), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
      state.dispose();
    },
  );

  for (final (width, brightness) in [
    (320.0, Brightness.light),
    (390.0, Brightness.light),
    (600.0, Brightness.light),
    (1024.0, Brightness.light),
    (390.0, Brightness.dark),
  ]) {
    testWidgets(
      'workspace layouts fit ${width.toInt()}px in ${brightness.name} with enlarged text',
      (tester) async {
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
        final state = LayoutAppState(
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
              'stage': 'growing',
              if (i == 0) ...{'latitude': -8.1, 'longitude': -79.0},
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
            const CropWizardPage(),
            const CropOverviewPage(),
            const CropDetailsPage(),
            const Scaffold(body: WorkTab()),
            const TaskDetailPage(
              task: {
                'id': 'tarea-prueba',
                'crop_id': 'crop-1',
                'field_rule_id': 'regla-prueba',
                'title': 'Tarea recomendada',
                'category': 'fertilization',
                'status': 'pending',
              },
            ),
            const ReportFormPage(kind: 'incident'),
            const ReportsPage(),
            const CoursesPage(),
            const ParcelServicePage(),
            const Scaffold(body: ProfileTab()),
            const Scaffold(body: ProgressTab()),
          ]) {
            await tester.pumpWidget(
              ChangeNotifierProvider<AppState>.value(
                value: state,
                child: MaterialApp(
                  theme: agroTheme(brightness: brightness),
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
            if (screen is AppShell) {
              expect(
                find.byType(NavigationRail),
                width >= 1024 ? findsOneWidget : findsNothing,
              );
              expect(
                find.byType(NavigationBar),
                width < 1024 ? findsOneWidget : findsNothing,
              );
              if (width >= 1024) {
                await tester.tap(find.byTooltip('Colapsar barra lateral'));
                await tester.pumpAndSettle();
                expect(
                  tester
                      .widget<NavigationRail>(find.byType(NavigationRail))
                      .extended,
                  isFalse,
                );
                await tester.tap(find.byTooltip('Expandir barra lateral'));
                await tester.pumpAndSettle();
                expect(
                  tester
                      .widget<NavigationRail>(find.byType(NavigationRail))
                      .extended,
                  isTrue,
                );
                await tester.scrollUntilVisible(
                  find.text('Clima de la parcela'),
                  250,
                  scrollable:
                      find
                          .descendant(
                            of: find.byType(HomeTab),
                            matching: find.byType(Scrollable),
                          )
                          .first,
                );
                expect(find.text('25 °C'), findsOneWidget);
              }
            }
            final failure = tester.takeException();
            expect(
              failure,
              isNull,
              reason:
                  '${screen is Scaffold ? screen.body.runtimeType : screen.runtimeType}, width=$width, scale=$scale',
            );
            final scroll = find.byType(Scrollable).first;
            if (screen is ParcelServicePage) {
              expect(find.byTooltip('Ver favoritas'), findsOneWidget);
              expect(find.text('Publicadas'), findsNothing);
              await tester.tap(find.text('Plagas y enfermedades'));
              await tester.pumpAndSettle();
              expect(find.text('Ficha general de prueba'), findsNothing);
              for (final title in [
                'Ficha de prueba en crecimiento',
                'Ficha de prueba en producción',
              ]) {
                final guide = find.text(title);
                await tester.scrollUntilVisible(
                  guide,
                  180,
                  scrollable: find.byType(Scrollable).first,
                );
                expect(guide, findsOneWidget);
              }
            }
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
      },
    );
  }
}
