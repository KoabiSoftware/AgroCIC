import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:http_parser/http_parser.dart';
import 'package:supabase_flutter/supabase_flutter.dart' hide MultipartFile;

import 'config.dart';
import 'models.dart';

class Api {
  Api(this.auth) {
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
              options.extra['actor_user_id'] != actor) {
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
          final token = auth.currentSession?.accessToken;
          if (token != null) options.headers['Authorization'] = 'Bearer $token';
          handler.next(options);
        },
        onError: (error, handler) async {
          if (error.response?.statusCode == 401 &&
              error.requestOptions.extra['retried'] != true &&
              error.requestOptions.extra['actor_user_id'] ==
                  auth.currentUser?.id &&
              auth.currentSession != null) {
            try {
              final result = await auth.refreshSession();
              if (result.session != null &&
                  result.session!.user.id ==
                      error.requestOptions.extra['actor_user_id'] &&
                  auth.currentUser?.id ==
                      error.requestOptions.extra['actor_user_id']) {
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
  }) async {
    final extension = filename.split('.').last.toLowerCase();
    final type =
        extension == 'pdf'
            ? MediaType('application', 'pdf')
            : MediaType('image', extension == 'jpg' ? 'jpeg' : extension);
    final data = FormData.fromMap({
      'file': MultipartFile.fromBytes(
        bytes,
        filename: filename,
        contentType: type,
      ),
      if (cropId != null) 'crop_id': cropId,
    });
    return asJson((await dio.post<dynamic>('/uploads', data: data)).data);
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
