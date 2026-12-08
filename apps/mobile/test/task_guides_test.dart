import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:agrocic_mobile/core/api.dart';
import 'package:agrocic_mobile/core/app_state.dart';
import 'package:agrocic_mobile/screens/work.dart';
import 'package:agrocic_mobile/screens/parcel_services.dart';

const _webp =
    'UklGRjQAAABXRUJQVlA4ICgAAACQAQCdASoDAAIAAUAmJZACdLoAA5gA/u1N3/gLp7oxb/G83mtWIAAA';
const _task = {
  'id': 'task',
  'crop_id': 'plot',
  'field_rule_id': 'rule',
  'title': 'Inspección QA',
  'status': 'pending',
  'category': 'observation',
};

class _GuideApi extends Api {
  _GuideApi(super.auth);

  bool online = true;
  Map<String, dynamic> agenda = {};
  Map<String, dynamic> soilCalculation = {};
  List<Map<String, dynamic>> analyses = [];
  Map<String, dynamic>? illustration = {
    'webp_base64': _webp,
    'alt_text': 'Ilustración de prueba',
  };

  @override
  Future<dynamic> get(String path) async {
    if (!online) {
      throw DioException(
        requestOptions: RequestOptions(path: path),
        type: DioExceptionType.connectionError,
      );
    }
    return switch (path) {
      '/field-rules/rule/guide' => {
        'version': 2,
        'explanation': 'Motivo de prueba',
        'steps': ['Revisar el sector de prueba'],
        'illustration': illustration,
      },
      '/crops/plot/agenda' => agenda,
      '/crops/plot/soil-analyses' => analyses,
      '/crops/plot/calculations' => soilCalculation,
      '/crops/plot/plans' => [
        {'status': 'draft'},
      ],
      _ => [],
    };
  }
}

class _FieldState extends AppState {
  _FieldState(super.client, super.prefs, {super.apiOverride});

  @override
  String get userId => 'qa-actor';
}

void main() {
  late SupabaseClient client;
  late _GuideApi api;
  late _FieldState state;

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    client = SupabaseClient(
      'http://localhost:54321',
      'test-key',
      authOptions: const AuthClientOptions(autoRefreshToken: false),
    );
    api = _GuideApi(client.auth);
    state = _FieldState(
      client,
      await SharedPreferences.getInstance(),
      apiOverride: api,
    );
    state.crops = [
      {'id': 'plot', 'name': 'Parcela QA', 'stage': 'nursery'},
    ];
    state.selectedCropId = 'plot';
  });

  tearDown(() async {
    state.dispose();
    await client.dispose();
  });

  Widget screen(Widget child) => ChangeNotifierProvider<AppState>.value(
    value: state,
    child: MaterialApp(home: child),
  );

  testWidgets('Downloads a version and reopens its WebP guide offline', (
    tester,
  ) async {
    await tester.pumpWidget(screen(const TaskDetailPage(task: _task)));
    await tester.pumpAndSettle();
    expect(find.bySemanticsLabel('Ilustración de prueba'), findsOneWidget);
    expect(find.text('Guía técnica · Versión 2'), findsOneWidget);
    expect(find.text('Motivo de prueba'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('Paso 1').hitTestable(),
      150,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('Paso 1'));
    await tester.pumpAndSettle();
    expect(find.text('Revisar el sector de prueba'), findsOneWidget);

    await tester.pumpWidget(const SizedBox.shrink());
    api.online = false;
    await tester.pumpWidget(screen(const TaskDetailPage(task: _task)));
    await tester.pumpAndSettle();
    expect(find.bySemanticsLabel('Ilustración de prueba'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('Paso 1').hitTestable(),
      150,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('Paso 1'));
    await tester.pumpAndSettle();
    expect(find.text('Revisar el sector de prueba'), findsOneWidget);
    expect(
      find.text('Conéctate para descargar la guía completa.'),
      findsNothing,
    );
  });

  testWidgets('Keeps the reason, steps and result button without an image', (
    tester,
  ) async {
    api.illustration = null;
    await tester.pumpWidget(screen(const TaskDetailPage(task: _task)));
    await tester.pumpAndSettle();
    expect(find.bySemanticsLabel('Ilustración de prueba'), findsNothing);
    expect(find.text('Motivo de prueba'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('Paso 1').hitTestable(),
      150,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('Paso 1'));
    await tester.pumpAndSettle();
    expect(find.text('Revisar el sector de prueba'), findsOneWidget);
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -250));
    await tester.pumpAndSettle();
    expect(find.text('Registrar resultado'), findsOneWidget);
  });

  testWidgets(
    'Soil page recovers its downloaded review and reloads after reconnecting',
    (tester) async {
      api.analyses = [
        {
          'id': 'soil-qa',
          'sample_code': 'SOIL-QA',
          'source': 'Informe QA',
          'review_status': 'pending',
          'original_path': 'qa/report.pdf',
          'issues': [
            {
              'title': 'Revisión de resultados pendiente',
              'message': 'Cotejar resultados.',
              'responsible': 'Agrónomo autorizado',
            },
          ],
        },
      ];
      await tester.pumpWidget(
        screen(const ParcelServicePage(ParcelService.soil)),
      );
      await tester.pumpAndSettle();
      final download = find.text('Guardar para consultar sin internet');
      await tester.scrollUntilVisible(download, 200);
      await tester.tap(download);
      await tester.pumpAndSettle();
      api.online = false;
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();
      expect(find.textContaining('Datos descargados'), findsOneWidget);
      expect(find.textContaining('Revisión pendiente'), findsOneWidget);
      api.analyses = [
        {
          ...api.analyses.single,
          'review_status': 'validated',
          'validated_parameters': [
            {
              'label': 'Fósforo',
              'value': 5,
              'unit': 'ppm',
              'table': 'Informe QA, p. 1',
            },
          ],
        },
      ];
      api.online = true;
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();
      expect(find.textContaining('Datos descargados'), findsNothing);
      expect(find.textContaining('Datos validados'), findsOneWidget);
      await tester.tap(find.text('SOIL-QA · Informe QA'));
      await tester.pumpAndSettle();
      expect(find.text('Fósforo · 5 ppm'), findsOneWidget);
      expect(find.text('Abrir original'), findsOneWidget);
    },
  );

  testWidgets('Shows an evaluated empty day even while formulas are pending', (
    tester,
  ) async {
    api.agenda = {'tasks': [], 'routine_evaluated': true, 'review_count': 0};
    await tester.pumpWidget(screen(const Scaffold(body: WorkTab())));
    await tester.pumpAndSettle();
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -350));
    await tester.pumpAndSettle();
    expect(find.text('Hoy no tienes labores disponibles.'), findsOneWidget);
  });

  testWidgets(
    'Fertilization shows the saved calculation, soil source and units from the API',
    (tester) async {
      api.soilCalculation = {
        'status': 'calculated',
        'message': 'Resultado del método publicado',
        'source_message': 'Plan basado en el análisis de tu parcela',
        'source': {'sample_code': 'PILOT-QA', 'sampled_on': '2026-10-01'},
        'result': {
          'calcio_fuente_g_planta': {'value': 0, 'unit': 'g/planta'},
        },
        'saved_plan': {'id': 'saved-pilot'},
      };
      await tester.pumpWidget(
        screen(const ParcelServicePage(ParcelService.calculation)),
      );
      await tester.pumpAndSettle();
      expect(
        find.text('Plan basado en el análisis de tu parcela'),
        findsOneWidget,
      );
      expect(find.text('PILOT-QA'), findsOneWidget);
      expect(find.text('calcio fuente g planta'), findsOneWidget);
      expect(find.text('0 g/planta'), findsOneWidget);
    },
  );

  testWidgets('Keeps today’s task available while another case is in review', (
    tester,
  ) async {
    api.agenda = {
      'tasks': [
        {..._task, 'due_at': DateTime.now().toUtc().toIso8601String()},
      ],
      'routine_evaluated': true,
      'review_count': 1,
    };
    await tester.pumpWidget(screen(const Scaffold(body: WorkTab())));
    await tester.pumpAndSettle();
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -350));
    await tester.pumpAndSettle();
    expect(find.text('Inspección QA'), findsOneWidget);
    expect(find.text('Comenzar'), findsOneWidget);
    expect(
      find.text('Hay labores que requieren revisión individual del agrónomo.'),
      findsOneWidget,
    );
    expect(find.text('Hoy no tienes labores programadas'), findsNothing);
    await tester.tap(find.text('Comenzar'));
    await tester.pumpAndSettle();
    expect(find.text('Guía técnica · Versión 2'), findsOneWidget);
  });
}
