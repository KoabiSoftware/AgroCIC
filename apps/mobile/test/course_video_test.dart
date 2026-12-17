import 'package:agrocic_mobile/screens/course_detail.dart';
import 'package:agrocic_mobile/widgets/learning_media.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('The YouTube WebView identifies the installed AgroCIC app', () {
    expect(mobileYoutubeParams.origin, 'https://io.agrocic.app');
  });
  for (final status in [200, 401, 503]) {
    test(
      'YouTube oEmbed response $status selects the playback option',
      () async {
        final http = Dio();
        addTearDown(http.close);
        const id = 'Abcd1234_fg';
        late RequestOptions request;
        http.interceptors.add(
          InterceptorsWrapper(
            onRequest: (options, handler) {
              request = options;
              handler.resolve(
                Response<String>(
                  requestOptions: options,
                  statusCode: status,
                  data: '',
                ),
              );
            },
          ),
        );
        expect(await youtubeExternalOnly(id, client: http), status == 401);
        expect(request.uri.host, 'www.youtube.com');
        expect(
          request.uri.queryParameters['url'],
          'https://www.youtube.com/watch?v=$id',
        );
        expect(request.headers.containsKey('Authorization'), isFalse);
      },
    );
  }
}
