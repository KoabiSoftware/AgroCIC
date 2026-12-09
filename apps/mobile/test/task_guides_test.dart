import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:agrocic_mobile/core/api.dart';
import 'package:agrocic_mobile/core/app_state.dart';
import 'package:agrocic_mobile/screens/work.dart';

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
    expect(find.text('La hice'), findsOneWidget);
  });

  testWidgets('Hides the empty agenda and keeps the plan available', (
    tester,
  ) async {
    api.agenda = {'tasks': [], 'routine_evaluated': true, 'review_count': 0};
    await tester.pumpWidget(screen(const Scaffold(body: WorkTab())));
    await tester.pumpAndSettle();
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -350));
    await tester.pumpAndSettle();
    expect(find.text('Agenda de la parcela'), findsNothing);
    expect(find.text('Plan de fertilización'), findsOneWidget);
  });

  testWidgets(
    'Fertilization shows the saved calculation, soil source and units from the API',
    (tester) async {
      api.agenda = {
        'calculation': {
          'status': 'calculated',
          'farmer_message': 'Tu recomendación está disponible.',
          'source': {
            'locality': 'Lamas, San Martín',
            'sampled_on': '2026-10-01',
          },
          'result': {
            'calcio_fuente_g_planta': {'value': 0, 'unit': 'g/planta'},
          },
          'saved_plan': {'id': 'regional-qa'},
        },
      };
      await tester.pumpWidget(screen(const Scaffold(body: WorkTab())));
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(find.text('0 g/planta'), 150);
      expect(
        find.text('Referencia de suelo de Lamas, San Martín'),
        findsOneWidget,
      );
      expect(find.text('calcio fuente g planta'), findsOneWidget);
      expect(find.text('Adjuntar informe'), findsNothing);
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
