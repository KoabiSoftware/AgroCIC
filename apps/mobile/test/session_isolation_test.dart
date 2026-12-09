import 'dart:async';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:agrocic_mobile/core/api.dart';
import 'package:agrocic_mobile/core/app_state.dart';

class SessionApi extends Api {
  SessionApi(super.auth);
  String actor = 'farmer-a';
  bool unavailable = false;
  bool profileMissing = false;
  final List<String> requests = [];
  Completer<void>? gate;
  @override
  Future<dynamic> get(String path) async {
    requests.add(path);
    if (path == '/me' && profileMissing) {
      final request = RequestOptions(path: path);
      throw DioException(
        requestOptions: request,
        response: Response(
          requestOptions: request,
          statusCode: 503,
          data: {'message': 'Faltan las migraciones de Supabase.'},
        ),
      );
    }
    final capturedActor = actor;
    final capturedGate = gate;
    if (capturedGate != null) await capturedGate.future;
    if (unavailable) {
      throw DioException(
        requestOptions: RequestOptions(path: path),
        type: DioExceptionType.connectionError,
      );
    }
    if (path == '/me') return {'id': capturedActor, 'full_name': capturedActor};
    if (path == '/crops?scope=own') {
      return [
        {
          'id': 'crop-$capturedActor',
          'name': 'Parcela de $capturedActor',
          'owner_id': capturedActor,
        },
      ];
    }
    if (path.endsWith('/summary')) {
      return {
        'crop': {'owner_id': capturedActor},
        'information': {'completed': 1, 'total': 5, 'missing': []},
      };
    }
    if (path == '/progress') return {'points': 10};
    return [];
  }
}

class SessionState extends AppState {
  SessionState(super.client, super.prefs, this.actor, Api api)
    : super(apiOverride: api);
  String? actor;
  @override
  String? get userId => actor;
  @override
  bool get signedIn => actor != null;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late SupabaseClient client;
  late SessionApi api;
  late SessionState state;
  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    client = SupabaseClient(
      'http://localhost:54321',
      'test-key',
      authOptions: const AuthClientOptions(autoRefreshToken: false),
    );
    api = SessionApi(client.auth);
    state = SessionState(client, prefs, 'farmer-a', api);
  });
  tearDown(() async {
    state.dispose();
    await client.dispose();
  });

  test(
    'new account never inherits old crop cache when backend is unavailable',
    () async {
      await state.refresh();
      expect(state.profile['id'], 'farmer-a');
      expect(state.crops, isNotEmpty);
      state.actor = api.actor = 'farmer-b';
      api.unavailable = true;
      await state.refresh();
      expect(state.profile, isEmpty);
      expect(state.crops, isEmpty);
      expect(state.summary, isEmpty);
      expect(state.selectedCropId, isNull);
      expect(state.error, isNotNull);
    },
  );

  test(
    'profile configuration failure prevents dependent requests and retry restores real refresh flow',
    () async {
      api.profileMissing = true;
      await state.refresh();
      expect(api.requests, ['/me']);
      expect(state.profile, isEmpty);
      expect(state.error, 'Faltan las migraciones de Supabase.');
      api.profileMissing = false;
      api.requests.clear();
      await state.refresh();
      expect(api.requests.first, '/me');
      expect(api.requests, contains('/crops?scope=own'));
      expect(state.profile['id'], 'farmer-a');
      expect(state.error, isNull);
    },
  );

  test(
    'late response from previous account cannot overwrite current account',
    () async {
      final first = Completer<void>();
      api.gate = first;
      final oldRequest = state.refresh();
      await Future<void>.delayed(Duration.zero);
      state.actor = api.actor = 'farmer-b';
      api.gate = null;
      await state.refresh();
      first.complete();
      await oldRequest;
      expect(state.profile['id'], 'farmer-b');
      expect(state.crops.single['owner_id'], 'farmer-b');
      expect(state.summary['crop']['owner_id'], 'farmer-b');
    },
  );
}
