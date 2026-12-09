import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:path_provider/path_provider.dart';
import 'package:uuid/uuid.dart';

import 'app_state.dart';
import 'models.dart';

class CourseVideoDownload {
  const CourseVideoDownload({
    required this.id,
    required this.source,
    required this.title,
    required this.file,
  });

  final String id;
  final String source;
  final String title;
  final File file;

  static const maxBytes = 50000000;
  static final _id = RegExp(r'^[a-f0-9-]{36}$');
  static final _source = RegExp(r'^[a-f0-9-]{36}/[a-f0-9-]{36}\.mp4$');

  static String _key(String user, String id) =>
      'agrocic.course-video.$user.$id';

  static File _file(Directory root, String user, String id, String source) {
    if (!_id.hasMatch(user) || !_id.hasMatch(id) || !_source.hasMatch(source)) {
      throw const FormatException(
        'La capacitación tiene un archivo no válido.',
      );
    }
    return File(
      '${root.path}/course-videos/$user/$id/${source.split('/').last}',
    );
  }

  static Future<CourseVideoDownload?> read(AppState state, String id) async {
    final user = state.userId;
    if (user == null) return null;
    final record = state.prefs.getString(_key(user, id));
    if (record == null) return null;
    try {
      final row = asJson(jsonDecode(record));
      final source = stringOf(row['source']);
      final file = _file(
        await getApplicationSupportDirectory(),
        user,
        id,
        source,
      );
      if (state.userId != user || !await file.exists()) return null;
      return CourseVideoDownload(
        id: id,
        source: source,
        title: stringOf(row['title']),
        file: file,
      );
    } on FormatException {
      return null;
    }
  }

  static Future<List<CourseVideoDownload>> list(AppState state) async {
    final user = state.userId;
    if (user == null) return [];
    final prefix = _key(user, '');
    final keys = state.prefs.getKeys().where((key) => key.startsWith(prefix));
    final saved = await Future.wait(
      keys.map((key) => read(state, key.substring(prefix.length))),
    );
    if (state.userId != user) return [];
    return saved.whereType<CourseVideoDownload>().toList()
      ..sort((first, second) => first.title.compareTo(second.title));
  }

  static Future<CourseVideoDownload> save(
    AppState state,
    String id,
    String source,
    String title,
    void Function(int received, int total) onProgress,
  ) async {
    final user = state.userId;
    final epoch = state.api.sessionEpoch;
    if (user == null) throw StateError('Inicia sesión para descargar videos.');
    final root = await getApplicationSupportDirectory();
    final file = _file(root, user, id, source);
    final previous = await read(state, id);
    final url =
        asJson(await state.api.get('/learning/courses/$id/video'))['url']
            as String;
    await file.parent.create(recursive: true);
    final partial = File('${file.path}.${const Uuid().v4()}.part');
    final transfer = Dio(
      BaseOptions(receiveTimeout: const Duration(seconds: 45)),
    );
    try {
      await transfer.download(url, partial.path, onReceiveProgress: onProgress);
      if (state.userId != user || state.api.sessionEpoch != epoch) {
        throw StateError('La sesión cambió durante la descarga.');
      }
      final size = await partial.length();
      if (size == 0 || size > maxBytes) {
        throw const FormatException('La descarga no se completó.');
      }
      await partial.rename(file.path);
      await state.prefs.setString(
        _key(user, id),
        jsonEncode({'source': source, 'title': title}),
      );
      if (previous != null && previous.file.path != file.path) {
        try {
          await previous.file.delete();
        } on FileSystemException {
          /* The new download is ready. */
        }
      }
      return CourseVideoDownload(
        id: id,
        source: source,
        title: title,
        file: file,
      );
    } finally {
      transfer.close();
      if (await partial.exists()) await partial.delete();
    }
  }

  Future<void> remove(AppState state) async {
    final user = state.userId;
    if (user == null) return;
    final current = await read(state, id);
    if (current?.file.path != file.path || state.userId != user) return;
    await file.delete();
    await state.prefs.remove(_key(user, id));
  }
}
