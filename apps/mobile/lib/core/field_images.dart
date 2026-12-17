import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;
import 'package:crypto/crypto.dart';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart';
import 'package:path_provider/path_provider.dart';

String _hash(String value) => sha256.convert(utf8.encode(value)).toString();

/// The server creates a new object path per upload. A fresh signature
/// for the same object must not invalidate the photo.
class FieldImages {
  FieldImages(this.actor, {this.directory, this.fetch});
  final String actor;
  final Directory? directory;
  final Future<Uint8List> Function(String url)? fetch;
  final _transfers = <String, Future<Uint8List>>{};
  final _http = Dio(
    BaseOptions(
      connectTimeout: const Duration(seconds: 10),
      receiveTimeout: const Duration(seconds: 18),
    ),
  );
  bool _closed = false;
  Future<Directory> _folder() async => Directory(
    '${(directory ?? await getApplicationSupportDirectory()).path}/field-images/${_hash(actor)}',
  );
  String key(String url) {
    final uri = Uri.parse(url);
    return _hash(
      uri.path.contains('/storage/v1/object/sign/')
          ? uri.replace(query: '', fragment: '').toString()
          : url,
    );
  }

  Future<Uint8List> bytes(String url) {
    final id = key(url);
    return _transfers.putIfAbsent(
      id,
      () => _read(id, url).whenComplete(() {
        _transfers.remove(id);
      }),
    );
  }

  Future<Uint8List> _read(String id, String url) async {
    if (_closed) throw StateError('Sesión cerrada.');
    File? file;
    if (!kIsWeb) {
      try {
        file = File('${(await _folder()).path}/$id');
        if (await file.exists()) {
          final data = await file.readAsBytes();
          if (data.isNotEmpty) return data;
        }
      } catch (_) {
        file = null;
      }
    }
    if (_closed) throw StateError('Sesión cerrada.');
    final data =
        fetch != null
            ? await fetch!(url)
            : Uint8List.fromList(
              (await _http.get<List<int>>(
                    url,
                    options: Options(responseType: ResponseType.bytes),
                  )).data ??
                  [],
            );
    if (data.isEmpty || _closed) throw StateError('Imagen no disponible.');
    if (file != null) {
      try {
        await file.parent.create(recursive: true);
        final temp = File('${file.path}.part');
        await temp.writeAsBytes(data, flush: true);
        if (!_closed) {
          await temp.rename(file.path);
        } else {
          await temp.delete();
        }
      } on FileSystemException {
        /* The photo is still available in memory. */
      }
    }
    return data;
  }

  Future<void> warm(Iterable<String> urls) async {
    final queue = urls.toSet().iterator;
    Future<void> worker() async {
      while (!_closed && queue.moveNext()) {
        try {
          await bytes(queue.current);
        } catch (_) {
          /* Retry when the guide is opened. */
        }
      }
    }

    await Future.wait([worker(), worker(), worker()]);
  }

  Future<void> discard(String url) async {
    if (kIsWeb) return;
    try {
      await File('${(await _folder()).path}/${key(url)}').delete();
    } catch (_) {}
  }

  Future<void> close({bool purge = false}) async {
    _closed = true;
    _http.close(force: true);
    if (!purge || kIsWeb) return;
    try {
      final folder = await _folder();
      if (await folder.exists()) await folder.delete(recursive: true);
    } catch (_) {}
  }
}

class FieldPhoto extends ImageProvider<FieldPhoto> {
  FieldPhoto(this.images, this.url) : id = images.key(url);
  final FieldImages images;
  final String url, id;
  @override
  Future<FieldPhoto> obtainKey(ImageConfiguration configuration) =>
      SynchronousFuture(this);
  @override
  ImageStreamCompleter loadImage(FieldPhoto key, ImageDecoderCallback decode) =>
      MultiFrameImageStreamCompleter(codec: _codec(decode), scale: 1);
  Future<ui.Codec> _codec(ImageDecoderCallback decode) async {
    try {
      final bytes = await images.bytes(url);
      try {
        return await decode(await ui.ImmutableBuffer.fromUint8List(bytes));
      } catch (_) {
        await images.discard(url);
        rethrow;
      }
    } catch (_) {
      scheduleMicrotask(() => PaintingBinding.instance.imageCache.evict(this));
      throw StateError('No se pudo abrir la foto.');
    }
  }

  @override
  bool operator ==(Object other) =>
      other is FieldPhoto && identical(images, other.images) && id == other.id;
  @override
  int get hashCode => Object.hash(images, id);
}
