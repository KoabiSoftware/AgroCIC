import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:agrocic_mobile/core/api.dart';
import 'package:agrocic_mobile/core/models.dart';
import 'package:agrocic_mobile/core/offline_queue.dart';

class FakeApi extends Api {
  FakeApi()
    : super(
        SupabaseClient(
          'http://localhost:54321',
          'test-key',
          authOptions: const AuthClientOptions(autoRefreshToken: false),
        ).auth,
      );
  Object? failure;
  final List<Json> sent = [];
  @override
  Future<dynamic> post(String path, [Json? body]) async {
    sent.add({'path': path, ...?body});
    if (failure != null) throw failure!;
    return body;
  }
}

class UnwritablePreferences implements SharedPreferences {
  @override
  String? getString(String key) => null;
  @override
  Future<bool> setString(String key, String value) async => false;
  @override
  dynamic noSuchMethod(Invocation invocation) => throw UnimplementedError();
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late SharedPreferences prefs;
  late FakeApi api;
  String? actor;
  late OfflineQueue queue;
  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    prefs = await SharedPreferences.getInstance();
    api = FakeApi();
    actor = 'farmer-a';
    queue = OfflineQueue(prefs, api, () => actor);
    await queue.activate(actor);
  });
  tearDown(() {
    queue.dispose();
    api.dio.close();
  });

  test(
    'failed local write never reports an offline save or sends the record',
    () async {
      final unavailableQueue = OfflineQueue(
        UnwritablePreferences(),
        api,
        () => actor,
      );
      await unavailableQueue.activate(actor);
      await expectLater(
        unavailableQueue.save(
          path: '/crops/crop-a/reports',
          cropId: 'crop-a',
          body: {'id': 'not-persisted'},
        ),
        throwsA(isA<Exception>()),
      );
      expect(unavailableQueue.count, 0);
      expect(unavailableQueue.storageError, isNotNull);
      expect(api.sent, isEmpty);
      unavailableQueue.dispose();
    },
  );

  test(
    'transport failure retains original UUID; retry sends same record once',
    () async {
      api.failure = DioException(
        requestOptions: RequestOptions(path: '/reports'),
        type: DioExceptionType.connectionError,
      );
      final result = await queue.save(
        path: '/crops/crop-a/reports',
        cropId: 'crop-a',
        body: {'id': 'same-client-uuid', 'title': 'Una observación'},
      );
      expect(result.queued, isTrue);
      expect(queue.count, 1);
      api.failure = null;
      await queue.flush();
      expect(queue.count, 0);
      expect(api.sent.map((item) => item['id']), [
        'same-client-uuid',
        'same-client-uuid',
      ]);
      await queue.flush();
      expect(api.sent.length, 2);
    },
  );

  test(
    'validation errors are surfaced and never stored as offline success',
    () async {
      final request = RequestOptions(path: '/reports');
      api.failure = DioException(
        requestOptions: request,
        type: DioExceptionType.badResponse,
        response: Response(
          requestOptions: request,
          statusCode: 400,
          data: {'message': 'Invalid date'},
        ),
      );
      await expectLater(
        queue.save(
          path: '/crops/crop-a/reports',
          cropId: 'crop-a',
          body: {'id': 'bad-request'},
        ),
        throwsA(isA<DioException>()),
      );
      expect(queue.count, 0);
    },
  );

  test('queue remains isolated when another account becomes active', () async {
    api.failure = DioException(
      requestOptions: RequestOptions(path: '/reports'),
      type: DioExceptionType.connectionError,
    );
    await queue.save(
      path: '/crops/crop-a/reports',
      cropId: 'crop-a',
      body: {'id': 'private-a'},
    );
    actor = 'farmer-b';
    await queue.activate(actor);
    expect(queue.count, 0);
    api.failure = null;
    await queue.flush();
    expect(api.sent.length, 1);
    actor = 'farmer-a';
    await queue.activate(actor);
    expect(queue.items.single['id'], 'private-a');
    await queue.clearOnSignOut();
    await queue.activate(actor);
    expect(queue.count, 0);
  });

  test('authentication and permission failures never classify as offline', () {
    for (final status in [400, 401, 403, 404, 409, 422]) {
      final request = RequestOptions(path: '/test');
      expect(
        canRetryOffline(
          DioException(
            requestOptions: request,
            type: DioExceptionType.badResponse,
            response: Response(requestOptions: request, statusCode: status),
          ),
        ),
        isFalse,
      );
    }
  });
}
