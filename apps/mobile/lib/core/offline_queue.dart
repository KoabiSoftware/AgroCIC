import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:uuid/uuid.dart';

import 'api.dart';
import 'models.dart';

/// Only user-generated reports and activities can enter this queue. UUIDs are
/// created before the first POST and retained for all retries (server idempotency).
class OfflineQueue extends ChangeNotifier {
  OfflineQueue(this.prefs, this.api, this.currentUserId);
  final SharedPreferences prefs;
  final Api api;
  final String? Function() currentUserId;
  String? _userId;
  List<Json> _items = [];
  bool busy = false;
  String? storageError;
  List<Json> get items => List.unmodifiable(_items);
  int get count => _items.length;
  String _key(String userId) => 'agrocic.queue.v1.$userId';

  Future<void> activate(String? userId) async {
    _userId = userId;
    _items = [];
    storageError = null;
    if (userId != null) {
      try {
        _items =
            asList(
              jsonDecode(prefs.getString(_key(userId)) ?? '[]'),
            ).where((item) => item['user_id'] == userId).toList();
      } catch (_) {
        _items = [];
      }
    }
    notifyListeners();
  }

  Future<void> _persist(String userId) async {
    if (_userId != userId) return;
    final encoded = jsonEncode(_items);
    // Bound photo payloads before writing preferences (localStorage on web).
    final limit = kIsWeb ? 2 * 1024 * 1024 : 8 * 1024 * 1024;
    if (utf8.encode(encoded).length > limit) {
      throw Exception(
        'La memoria de registros pendientes está llena. Sincroniza primero o utiliza fotografías más pequeñas.',
      );
    }
    final success = await prefs.setString(_key(userId), encoded);
    if (!success) {
      throw Exception(
        'No se pudo guardar el registro en este dispositivo. Libera espacio y vuelve a intentarlo.',
      );
    }
    storageError = null;
    notifyListeners();
  }

  Future<bool> _persistAfterConfirmedResult(String userId) async {
    try {
      await _persist(userId);
      return true;
    } catch (error) {
      storageError = errorMessage(error);
      notifyListeners();
      return false;
    }
  }

  void _assertUser(String userId) {
    if (_userId != userId || currentUserId() != userId) {
      throw StateError('La sesión cambió. Vuelve a iniciar sesión.');
    }
  }

  Future<void> _execute(Json operation, String userId) async {
    _assertUser(userId);
    final body = asJson(operation['body']);
    if (operation['independent_photos'] == true) {
      if (operation['report_saved'] != true) {
        await api.post(operation['path'] as String, body);
        _assertUser(userId);
        operation['report_saved'] = true;
        await _persist(userId);
      }
      final photos = asList(operation['photos']);
      for (final photo in photos) {
        _assertUser(userId);
        if (photo['path'] != null) continue;
        final result = await api.upload(
          base64Decode(photo['bytes'] as String),
          photo['name'] as String,
          path:
              '/reports/${operation['report_id'] ?? operation['id']}/photos/${photo['id']}',
        );
        _assertUser(userId);
        photo['path'] = result['path'];
        operation['photos'] = photos;
        await _persist(userId);
      }
      return;
    }
    final paths = List<String>.from(body['photo_paths'] as List? ?? []);
    final photos = asList(operation['photos']);
    for (final photo in photos) {
      _assertUser(userId);
      if (photo['path'] == null) {
        final result = await api.upload(
          base64Decode(photo['bytes'] as String),
          photo['name'] as String,
          cropId: operation['crop_id'] as String?,
        );
        photo['path'] = result['path'];
        // Retain uploaded paths after a later POST fails, avoiding duplicate uploads.
        operation['photos'] = photos;
        await _persist(userId);
      }
      if (!paths.contains(photo['path'])) paths.add(photo['path'] as String);
    }
    _assertUser(userId);
    if (photos.isNotEmpty || body.containsKey('photo_paths')) {
      body['photo_paths'] = paths;
    }
    await api.post(operation['path'] as String, body);
    _assertUser(userId);
  }

  Future<SavedRecord> save({
    required String path,
    required String cropId,
    required Json body,
    List<Json> photos = const [],
    bool independentPhotos = false,
    String? attachmentReportId,
  }) async {
    final userId = currentUserId();
    if (userId == null) throw StateError('Inicia sesión para guardar.');
    _assertUser(userId);
    final operation = <String, dynamic>{
      'id': body['id'],
      'user_id': userId,
      'crop_id': cropId,
      'path': path,
      'body': body,
      'photos':
          independentPhotos
              ? photos
                  .map(
                    (photo) => {
                      ...photo,
                      'id': photo['id'] ?? const Uuid().v4(),
                    },
                  )
                  .toList()
              : photos,
      if (independentPhotos) 'independent_photos': true,
      if (attachmentReportId != null) ...{
        'report_id': attachmentReportId,
        'report_saved': true,
      },
      'created_at': DateTime.now().toUtc().toIso8601String(),
    };
    _items.add(operation);
    try {
      await _persist(userId);
      _assertUser(userId);
    } catch (error) {
      _items.remove(operation);
      storageError = errorMessage(error);
      notifyListeners();
      rethrow;
    }
    if (busy) return SavedRecord(body['id'] as String, queued: true);
    busy = true;
    notifyListeners();
    try {
      await _execute(operation, userId);
      if (_userId == userId) {
        _items.removeWhere((item) => item['id'] == operation['id']);
      }
      // The server already confirmed this UUID. A failure cleaning the local
      // cache must not be reported as a failed server save. Retrying that UUID
      // later remains safe under the API's idempotency constraint.
      await _persistAfterConfirmedResult(userId);
      return SavedRecord(body['id'] as String);
    } catch (error) {
      if (canRetryOffline(error) || operation['report_saved'] == true) {
        if (!canRetryOffline(error)) {
          operation['error'] = errorMessage(error);
          await _persistAfterConfirmedResult(userId);
        }
        return SavedRecord(body['id'] as String, queued: true);
      }
      if (_userId == userId) {
        _items.removeWhere((item) => item['id'] == operation['id']);
      }
      await _persistAfterConfirmedResult(userId);
      rethrow;
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  Future<bool> flush() async {
    final userId = currentUserId();
    if (busy || userId == null || userId != _userId || _items.isEmpty) {
      return false;
    }
    var sent = false;
    busy = true;
    notifyListeners();
    try {
      for (final item in List<Json>.from(_items)) {
        if (_userId != userId || currentUserId() != userId) break;
        if (!_items.contains(item)) continue;
        try {
          item.remove('error');
          await _execute(item, userId);
          sent = true;
          if (_userId == userId) {
            _items.removeWhere((entry) => entry['id'] == item['id']);
          }
          if (!await _persistAfterConfirmedResult(userId)) break;
        } catch (error) {
          item['error'] = errorMessage(error);
          if (!await _persistAfterConfirmedResult(userId)) break;
          // A transport error stops the batch. Validation/permission errors stay
          // visible so the user can discard them; they never masquerade as synced.
          if (canRetryOffline(error) || currentUserId() != userId) break;
        }
      }
    } finally {
      busy = false;
      notifyListeners();
    }
    return sent;
  }

  Future<void> discard(String id) async {
    final userId = currentUserId();
    if (userId == null || busy) return;
    _assertUser(userId);
    final previous = List<Json>.from(_items);
    _items.removeWhere((item) => item['id'] == id);
    try {
      await _persist(userId);
    } catch (error) {
      _items = previous;
      storageError = errorMessage(error);
      notifyListeners();
      rethrow;
    }
  }

  Future<void> discardParcel(String cropId) async {
    final userId = currentUserId();
    if (userId == null || _userId != userId) return;
    _items.removeWhere((item) => item['crop_id'] == cropId);
    await _persistAfterConfirmedResult(userId);
  }

  Future<void> clearOnSignOut() async {
    final oldUser = _userId;
    _userId = null;
    _items = [];
    if (oldUser != null) await prefs.remove(_key(oldUser));
    notifyListeners();
  }
}
