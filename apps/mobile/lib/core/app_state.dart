import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'api.dart';
import 'models.dart';
import 'offline_queue.dart';

class AppState extends ChangeNotifier {
  AppState(this.client, this.prefs, {Api? apiOverride})
    : api = apiOverride ?? Api(client.auth) {
    queue = OfflineQueue(prefs, api, () => userId);
    queue.addListener(notifyListeners);
  }
  final SupabaseClient client;
  final SharedPreferences prefs;
  final Api api;
  late final OfflineQueue queue;
  StreamSubscription<AuthState>? _authSubscription;
  bool loading = true;
  bool recoveringPassword = false;
  String? error;
  Json profile = {};
  List<Json> crops = [];
  List<Json> cropTypes = [];
  Json summary = {};
  Json progress = {};
  String? selectedCropId;
  String? _loadedUser;
  int _refreshEpoch = 0;
  int _summaryRequest = 0;
  bool get signedIn => client.auth.currentUser != null;
  String? get userId => client.auth.currentUser?.id;
  Json? get crop {
    for (final item in crops) {
      if (item['id'] == selectedCropId) return item;
    }
    return null;
  }

  Future<void> initialize() async {
    _authSubscription = client.auth.onAuthStateChange.listen((event) {
      if (event.event == AuthChangeEvent.passwordRecovery) {
        recoveringPassword = true;
        notifyListeners();
      }
      if (event.event == AuthChangeEvent.signedOut) {
        final oldUser = _loadedUser;
        if (oldUser != null) unawaited(_clearCache(oldUser));
        _refreshEpoch++;
        recoveringPassword = false;
        _loadedUser = null;
        profile = {};
        crops = [];
        summary = {};
        progress = {};
        selectedCropId = null;
        unawaited(queue.clearOnSignOut());
        loading = false;
        notifyListeners();
      } else if (event.session != null &&
          _loadedUser != event.session!.user.id) {
        if (event.event != AuthChangeEvent.passwordRecovery) {
          recoveringPassword = false;
        }
        unawaited(refresh());
      }
    });
    if (signedIn) {
      await refresh();
    } else {
      loading = false;
      notifyListeners();
    }
  }

  Future<void> refresh() async {
    final id = userId;
    if (id == null) return;
    final epoch = ++_refreshEpoch;
    loading = crops.isEmpty && profile.isEmpty;
    error = null;
    if (_loadedUser != id) {
      profile = {};
      crops = [];
      cropTypes = [];
      summary = {};
      progress = {};
      selectedCropId = null;
      _loadedUser = id;
      await queue.activate(id);
      if (userId != id || _loadedUser != id || epoch != _refreshEpoch) return;
      selectedCropId = prefs.getString('agrocic.active_crop.$id');
      _loadCache(id);
    }
    notifyListeners();
    try {
      final userProfile = await api.get('/me');
      if (userId != id || _loadedUser != id || epoch != _refreshEpoch) return;
      final results = await Future.wait([
        api.get('/crops'),
        api.get('/catalog/crop-types'),
        api.get('/progress'),
      ]);
      if (userId != id || _loadedUser != id || epoch != _refreshEpoch) return;
      profile = asJson(userProfile);
      crops = asList(results[0]);
      cropTypes = asList(results[1]);
      progress = asJson(results[2]);
      if (!crops.any((item) => item['id'] == selectedCropId)) {
        selectedCropId = crops.isEmpty ? null : crops.first['id'] as String;
      }
      await _saveCache(id);
      if (userId != id || _loadedUser != id || epoch != _refreshEpoch) return;
      await refreshSummary();
    } catch (failure) {
      if (userId != id || _loadedUser != id || epoch != _refreshEpoch) return;
      error = errorMessage(failure);
    }
    if (userId != id || _loadedUser != id || epoch != _refreshEpoch) return;
    loading = false;
    notifyListeners();
  }

  Future<void> refreshSummary() async {
    final request = ++_summaryRequest;
    final actor = userId;
    final cropId = selectedCropId;
    if (cropId == null || actor == null) {
      summary = {};
      return;
    }
    final result = await api.get('/crops/$cropId/summary');
    if (selectedCropId == cropId &&
        userId == actor &&
        _loadedUser == actor &&
        request == _summaryRequest) {
      summary = asJson(result);
      if (userId != null) {
        await prefs.setString(
          'agrocic.summary.$actor.$cropId',
          jsonEncode(summary),
        );
      }
    }
    if (userId == actor && _loadedUser == actor) notifyListeners();
  }

  Future<void> selectCrop(String id) async {
    final actor = userId;
    if (actor == null || !crops.any((crop) => crop['id'] == id)) return;
    selectedCropId = id;
    summary = {};
    if (userId != null) {
      await prefs.setString('agrocic.active_crop.$userId', id);
      if (userId != actor || _loadedUser != actor) return;
      try {
        summary = asJson(
          jsonDecode(prefs.getString('agrocic.summary.$userId.$id') ?? '{}'),
        );
      } catch (_) {
        summary = {};
      }
    }
    notifyListeners();
    try {
      await refreshSummary();
    } catch (failure) {
      if (userId != actor || _loadedUser != actor) return;
      error = errorMessage(failure);
      notifyListeners();
    }
  }

  Future<void> sync() async {
    await queue.flush();
    if (signedIn) await refresh();
  }

  Future<void> signOut() async {
    // The UI confirms loss of any pending local items before calling this method.
    await client.auth.signOut();
    await queue.clearOnSignOut();
  }

  void _loadCache(String id) {
    try {
      final cache = asJson(
        jsonDecode(prefs.getString('agrocic.cache.$id') ?? '{}'),
      );
      if (cache['user_id'] != id) return;
      profile = asJson(cache['profile']);
      crops = asList(cache['crops']);
      cropTypes = asList(cache['crop_types']);
      progress = asJson(cache['progress']);
      selectedCropId ??= crops.isEmpty ? null : crops.first['id'] as String;
      if (selectedCropId != null) {
        summary = asJson(
          jsonDecode(
            prefs.getString('agrocic.summary.$id.$selectedCropId') ?? '{}',
          ),
        );
      }
    } catch (_) {
      /* An invalid cache never replaces server data. */
    }
  }

  Future<void> _saveCache(String id) async {
    if (userId != id) return;
    await prefs.setString(
      'agrocic.cache.$id',
      jsonEncode({
        'user_id': id,
        'profile': profile,
        'crops': crops,
        'crop_types': cropTypes,
        'progress': progress,
        'saved_at': DateTime.now().toUtc().toIso8601String(),
      }),
    );
  }

  Future<void> _clearCache(String id) async {
    for (final key
        in prefs
            .getKeys()
            .where(
              (key) =>
                  key == 'agrocic.cache.$id' ||
                  key == 'agrocic.active_crop.$id' ||
                  key.startsWith('agrocic.summary.$id.'),
            )
            .toList()) {
      await prefs.remove(key);
    }
  }

  @override
  void dispose() {
    _authSubscription?.cancel();
    queue.removeListener(notifyListeners);
    queue.dispose();
    api.dio.close();
    super.dispose();
  }
}
