import 'dart:async';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:http_parser/http_parser.dart';
import 'package:supabase_flutter/supabase_flutter.dart' hide MultipartFile;

import 'config.dart';
import 'models.dart';

class Api {
  Api(this.auth) {
    _identity = auth.currentUser?.id;
    _subscription = auth.onAuthStateChange.listen((event) {
      final next = event.session?.user.id;
      if (event.event == AuthChangeEvent.signedOut ||
          (next != null && next != _identity)) {
        _identity = next;
        _epoch++;
      }
    });
    dio = Dio(
      BaseOptions(
        baseUrl: AppConfig.apiUrl,
        connectTimeout: const Duration(seconds: 12),
        receiveTimeout: const Duration(seconds: 30),
        sendTimeout: const Duration(seconds: 30),
      ),
    );
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          final actor = auth.currentUser?.id;
          if (options.extra.containsKey('actor_user_id') &&
              !inCurrentSession(options)) {
            handler.reject(
              DioException(
                requestOptions: options,
                type: DioExceptionType.cancel,
                message:
                    'La sesión cambió. Repite la acción desde tu cuenta actual.',
              ),
            );
            return;
          }
          options.extra['actor_user_id'] = actor;
          options.extra['auth_epoch'] = _epoch;
          final token = auth.currentSession?.accessToken;
          if (token != null) options.headers['Authorization'] = 'Bearer $token';
          handler.next(options);
        },
        onResponse: (response, handler) {
          if (!inCurrentSession(response.requestOptions)) {
            handler.reject(
              DioException(
                requestOptions: response.requestOptions,
                type: DioExceptionType.cancel,
                message: 'La sesión cambió.',
              ),
            );
            return;
          }
          handler.next(response);
        },
        onError: (error, handler) async {
          if (error.response?.statusCode == 401 &&
              error.requestOptions.extra['retried'] != true &&
              inCurrentSession(error.requestOptions) &&
              auth.currentSession != null) {
            try {
              final result = await auth.refreshSession();
              if (result.session != null &&
                  result.session!.user.id ==
                      error.requestOptions.extra['actor_user_id'] &&
                  inCurrentSession(error.requestOptions)) {
                final options = error.requestOptions;
                options.extra['retried'] = true;
                if (options.data is FormData) {
                  options.data = (options.data as FormData).clone();
                }
                options.headers['Authorization'] =
                    'Bearer ${result.session!.accessToken}';
                return handler.resolve(await dio.fetch(options));
              }
            } catch (_) {
              /* Original authentication failure is shown to the user. */
            }
          }
          handler.next(error);
        },
      ),
    );
  }
  final GoTrueClient auth;
  late final Dio dio;
  late final StreamSubscription<AuthState> _subscription;
  String? _identity;
  int _epoch = 0;
  int get sessionEpoch => _epoch;

  bool inCurrentSession(RequestOptions options) =>
      options.extra['actor_user_id'] == auth.currentUser?.id &&
      options.extra['auth_epoch'] == _epoch;

  void dispose() {
    unawaited(_subscription.cancel());
    dio.close();
  }

  Future<dynamic> get(String path) async => (await dio.get<dynamic>(path)).data;
  Future<dynamic> post(String path, [Json? body]) async =>
      (await dio.post<dynamic>(path, data: body ?? {})).data;
  Future<dynamic> patch(String path, Json body) async =>
      (await dio.patch<dynamic>(path, data: body)).data;
  Future<void> delete(String path, [Json? body]) async {
    await dio.delete<dynamic>(path, data: body);
  }

  Future<Json> upload(
    Uint8List bytes,
    String filename, {
    String? cropId,
    String path = '/uploads',
    Json metadata = const {},
  }) async {
    final extension = filename.split('.').last.toLowerCase();
    final type =
        extension == 'geojson' || extension == 'json'
            ? MediaType('application', 'geo+json')
            : extension == 'pdf'
            ? MediaType('application', 'pdf')
            : MediaType('image', extension == 'jpg' ? 'jpeg' : extension);
    final data = FormData.fromMap({
      'file': MultipartFile.fromBytes(
        bytes,
        filename: filename,
        contentType: type,
      ),
      if (cropId != null) 'crop_id': cropId,
      ...metadata,
    });
    return asJson((await dio.post<dynamic>(path, data: data)).data);
  }

  Future<String> signedUrl(String path) async {
    final data = asJson(
      (await dio.get<dynamic>(
        '/uploads/url',
        queryParameters: {'path': path},
      )).data,
    );
    return stringOf(data['signed_url'] ?? data['url']);
  }

  Future<String> exportCsv(String cropId) async =>
      (await dio.get<String>(
        '/crops/$cropId/export',
        options: Options(responseType: ResponseType.plain),
      )).data ??
      '';
}

bool canRetryOffline(Object error) {
  if (error is! DioException) return false;
  return error.type == DioExceptionType.connectionError ||
      error.type == DioExceptionType.connectionTimeout ||
      error.type == DioExceptionType.sendTimeout ||
      error.type == DioExceptionType.receiveTimeout ||
      (error.response?.statusCode ?? 0) >= 500;
}

String? parcelLimitCode(Object error) {
  if (error is! DioException || error.response?.statusCode != 409) return null;
  final data = error.response?.data;
  final code = data is Map ? data['code'] : null;
  return code == 'PARCEL_LIMIT_REACHED' || code == 'PARCEL_LIMIT_PENDING'
      ? code as String
      : null;
}

String errorMessage(Object error) {
  if (error is AuthException) {
    return switch (error.code) {
      'invalid_credentials' => 'El correo o la contraseña no son correctos.',
      'email_not_confirmed' => 'Confirma tu correo antes de iniciar sesión.',
      'user_already_exists' => 'Ya existe una cuenta con este correo.',
      'over_email_send_rate_limit' =>
        'Espera unos minutos antes de solicitar otro correo.',
      _ => error.message,
    };
  }
  if (error is DioException) {
    final data = error.response?.data;
    if (data is Map && data['message'] != null) {
      final message = data['message'];
      return message is List ? message.join('\n') : message.toString();
    }
    if (error.response?.statusCode == 401) {
      return 'Tu sesión caducó. Inicia sesión de nuevo.';
    }
    if (error.response?.statusCode == 403) {
      return 'No tienes permiso para esta acción.';
    }
    if ((error.response?.statusCode ?? 0) >= 500) {
      return 'La API respondió con un error del servidor. Tu conexión a internet puede funcionar; vuelve a intentar o contacta al administrador.';
    }
    if (canRetryOffline(error)) {
      return 'No pudimos conectar con el servidor de AgroCIC. Vuelve a intentarlo. Si continúa, comprueba que la app tenga la dirección actual del servidor.';
    }
    return 'No se pudo completar la solicitud. Inténtalo de nuevo.';
  }
  return error.toString().replaceFirst('Exception: ', '');
}
