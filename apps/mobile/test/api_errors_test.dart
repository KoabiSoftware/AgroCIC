import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:agrocic_mobile/core/api.dart';

void main() {
  test('profile configuration errors preserve the server explanation', () {
    final request = RequestOptions(path: '/me');
    final failure = DioException(
      requestOptions: request,
      response: Response(
        requestOptions: request,
        statusCode: 503,
        data: {'message': 'Faltan las migraciones de Supabase.'},
      ),
    );
    expect(errorMessage(failure), 'Faltan las migraciones de Supabase.');
  });
  test(
    'an unreachable local API does not assert that the phone has no internet',
    () {
      final failure = DioException(
        requestOptions: RequestOptions(path: '/me'),
        type: DioExceptionType.connectionError,
      );
      expect(errorMessage(failure), contains('servidor de AgroCIC'));
      expect(errorMessage(failure), contains('dirección actual del servidor'));
      expect(errorMessage(failure), isNot(contains('no tienes internet')));
    },
  );
  test(
    'an unstructured server failure is distinguished from a transport failure',
    () {
      final request = RequestOptions(path: '/me');
      final failure = DioException(
        requestOptions: request,
        response: Response(requestOptions: request, statusCode: 500),
      );
      expect(errorMessage(failure), contains('error del servidor'));
    },
  );
}
