import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'api.dart';
import 'models.dart';
import 'offline_queue.dart';
import 'task_reminders.dart';

class AppState extends ChangeNotifier {
  AppState(this.client, this.prefs, {Api? apiOverride})
    : api = apiOverride ?? Api(client.auth),
      _darkMode = prefs.getBool(_darkModePreference) ?? false {
    queue = OfflineQueue(prefs, api, () => userId);
    queue.addListener(notifyListeners);
  }
  final SupabaseClient client;
  static const _darkModePreference = 'agrocic.appearance.dark_mode';
  final SharedPreferences prefs;
  final Api api;
  late final OfflineQueue queue;
  StreamSubscription<AuthState>? _authSubscription;
  RealtimeChannel? _planChannel;
  Timer? _planBoundaryTimer;
  int _planRequest = 0;
  Json? premiumNotice;
  Timer? _syncTimer;
  bool loading = true;
  bool recoveringPassword = false;
  String? error;
  DateTime? lastServerSync;
  int recordsRevision = 0;
  Json profile = {};
  List<Json> crops = [];
  List<Json> cropTypes = [];
  Json summary = {};
  Json progress = {};
  String? selectedCropId;
  String? _loadedUser;
  int _refreshEpoch = 0;
  int _summaryRequest = 0;
  bool _darkMode;
  bool get darkMode => _darkMode;
  bool get signedIn => client.auth.currentUser != null;
  String? get userId => client.auth.currentUser?.id;
  Json? get crop {
    for (final item in crops) {
      if (item['id'] == selectedCropId) return item;
    }
    return null;
  }

  Future<void> setDarkMode(bool enabled) async {
    if (_darkMode == enabled) return;
    _darkMode = enabled;
    notifyListeners();
    await prefs.setBool(_darkModePreference, enabled);
  }

  Future<void> initialize() async {
    _syncTimer = Timer.periodic(const Duration(seconds: 20), (_) async {
      if (signedIn && queue.count > 0 && !queue.busy) {
        await sync(onlyIfSent: true);
      }
    });
    _authSubscription = client.auth.onAuthStateChange.listen((event) {
      if (event.event == AuthChangeEvent.passwordRecovery) {
        recoveringPassword = true;
        notifyListeners();
      }
      if (event.event == AuthChangeEvent.signedOut) {
        final oldUser = _loadedUser;
        if (oldUser != null) unawaited(_clearCache(oldUser));
        if (oldUser != null) unawaited(TaskReminders.instance.cancel(oldUser));
        _refreshEpoch++;
        recoveringPassword = false;
        lastServerSync = null;
        _loadedUser = null;
        profile = {};
        _clearPlanUpdates();
        crops = [];
        summary = {};
        progress = {};
        selectedCropId = null;
        unawaited(queue.activate(null));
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
      lastServerSync = null;
      profile = {};
      _clearPlanUpdates();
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
      loading = profile.isEmpty;
      _watchAccountPlan(id);
    }
    notifyListeners();
    try {
      final userProfile = await api.get('/me');
      if (userId != id || _loadedUser != id || epoch != _refreshEpoch) return;
      final results = await Future.wait([
        api.get('/crops?scope=own'),
        api.get('/catalog/crop-types'),
        api.get('/progress'),
      ]);
      if (userId != id || _loadedUser != id || epoch != _refreshEpoch) return;
      profile = asJson(userProfile);
      _schedulePlanBoundary(id);
      unawaited(_readPlanNotice(id));
      crops = asList(results[0]);
      cropTypes = asList(results[1]);
      progress = asJson(results[2]);
      if (!crops.any((item) => item['id'] == selectedCropId)) {
        selectedCropId = crops.isEmpty ? null : crops.first['id'] as String;
        summary =
            selectedCropId == null ? {} : _savedSummary(id, selectedCropId!);
      }
      await _saveCache(id);
      if (userId != id || _loadedUser != id || epoch != _refreshEpoch) return;
      await refreshSummary();
      if (userId == id && epoch == _refreshEpoch) {
        lastServerSync = DateTime.now();
        unawaited(refreshTaskReminders());
      }
    } catch (failure) {
      if (userId != id || _loadedUser != id || epoch != _refreshEpoch) return;
      error = errorMessage(failure);
    }
    if (userId != id || _loadedUser != id || epoch != _refreshEpoch) return;
    loading = false;
    notifyListeners();
  }

  void _clearPlanUpdates() {
    _planBoundaryTimer?.cancel();
    final channel = _planChannel;
    if (channel != null) unawaited(client.removeChannel(channel));
    _planChannel = null;
    _planRequest++;
    premiumNotice = null;
  }

  void _watchAccountPlan(String actor) {
    _planChannel = client
        .channel('account-plan-$actor')
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'notifications',
          filter: PostgresChangeFilter(
            type: PostgresChangeFilterType.eq,
            column: 'user_id',
            value: actor,
          ),
          callback: (payload) {
            if (payload.newRecord['target_type'] == 'account_plan') {
              unawaited(_refreshAccountPlan(actor));
            }
          },
        )
        .subscribe((status, _) {
          if (status == RealtimeSubscribeStatus.subscribed) {
            unawaited(_refreshAccountPlan(actor));
          }
        });
  }

  Future<void> _refreshAccountPlan(String actor) async {
    try {
      final current = asJson(await api.get('/me'));
      if (userId != actor || _loadedUser != actor || current['id'] != actor) {
        return;
      }
      profile = current;
      _schedulePlanBoundary(actor);
      await _readPlanNotice(actor);
    } catch (_) {
      // Keep the last state during intermittent connections.
    }
  }

  DateTime? _limaStart(dynamic date) =>
      date is String ? DateTime.tryParse('${date}T00:00:00-05:00') : null;

  void _schedulePlanBoundary(String actor) {
    _planBoundaryTimer?.cancel();
    final now = DateTime.now();
    final ends = _limaStart(
      profile['premium_until'],
    )?.add(const Duration(days: 1));
    final starts = _limaStart(profile['premium_from']);
    final boundary = starts != null && starts.isAfter(now) ? starts : ends;
    if (boundary != null && boundary.isAfter(now)) {
      _planBoundaryTimer = Timer(
        boundary.difference(now) + const Duration(milliseconds: 100),
        () => unawaited(_refreshAccountPlan(actor)),
      );
    }
  }

  Future<void> _readPlanNotice(String actor) async {
    final request = ++_planRequest;
    final assignment = profile['premium_assignment_id'];
    final expires = _limaStart(
      profile['premium_until'],
    )?.add(const Duration(days: 1));
    if (assignment is! String ||
        expires == null ||
        !expires.isAfter(DateTime.now())) {
      premiumNotice = null;
      notifyListeners();
      return;
    }
    try {
      final result = asJson(await api.get('/me/premium-notice/$assignment'));
      final notice = asJson(result['notice']);
      if (userId != actor || _loadedUser != actor || request != _planRequest) {
        return;
      }
      premiumNotice = notice.isEmpty ? null : notice;
      notifyListeners();
    } catch (_) {
      // The notice remains available in the next successful read.
    }
  }

  Future<void> dismissPremiumNotice() async {
    final id = premiumNotice?['id'];
    final actor = userId;
    if (id is! String || actor == null) return;
    await api.patch('/notifications/$id/read', {});
    if (actor == userId && id == premiumNotice?['id']) {
      _planRequest++;
      premiumNotice = null;
      notifyListeners();
    }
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
      if (cachedDownload('/crops/$cropId/reports') == null) {
        unawaited(
          downloaded(
            '/crops/$cropId/reports',
          ).then<void>((_) {}, onError: (Object _) {}),
        );
      }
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
    final epoch = _refreshEpoch;
    selectedCropId = id;
    summary = _savedSummary(actor, id);
    error = null;
    notifyListeners();
    try {
      await prefs.setString('agrocic.active_crop.$actor', id);
      if (userId != actor || _loadedUser != actor || selectedCropId != id) {
        return;
      }
      await refreshSummary();
      if (userId == actor &&
          _loadedUser == actor &&
          epoch == _refreshEpoch &&
          selectedCropId == id) {
        lastServerSync = DateTime.now();
        error = null;
        notifyListeners();
      }
    } catch (failure) {
      if (userId != actor ||
          _loadedUser != actor ||
          epoch != _refreshEpoch ||
          selectedCropId != id) {
        return;
      }
      error = errorMessage(failure);
      notifyListeners();
    }
  }

  Future<void> deleteCrop(String cropId) async {
    final actor = userId;
    if (actor == null || !crops.any((crop) => crop['id'] == cropId)) {
      throw StateError('La parcela ya no está disponible en tu cuenta.');
    }
    await api.delete('/crops/$cropId/permanent');
    if (userId != actor || _loadedUser != actor) return;
    _refreshEpoch++;
    crops = crops.where((crop) => crop['id'] != cropId).toList();
    if (selectedCropId == cropId) {
      selectedCropId = crops.firstOrNull?['id'] as String?;
      summary =
          selectedCropId == null ? {} : _savedSummary(actor, selectedCropId!);
    }
    notifyListeners();
    await queue.discardParcel(cropId);
    await prefs.remove('agrocic.summary.$actor.$cropId');
    final parcelDownloads = 'agrocic.download.$actor./crops/$cropId/';
    for (final key in prefs.getKeys().where(
      (key) => key.startsWith(parcelDownloads),
    )) {
      await prefs.remove(key);
    }
    final selection = 'agrocic.active_crop.$actor';
    if (prefs.getString(selection) == cropId) await prefs.remove(selection);
    await _saveCache(actor);
    if (userId == actor) await refresh();
  }

  Future<void> redeemCourse(String courseId, int cost) async {
    final actor = userId;
    final epoch = api.sessionEpoch;
    final result = asJson(
      await api.post('/learning/courses/$courseId/redeem', {
        'expected_cost': cost,
      }),
    );
    if (actor == null || userId != actor || api.sessionEpoch != epoch) return;
    if (result['available_coins'] case final num coins) {
      progress = {
        ...progress,
        'available_coins': coins,
        if (progress['points'] case final num points)
          'spent_coins': points - coins,
      };
      notifyListeners();
    }
  }

  Future<void> sync({bool onlyIfSent = false}) async {
    final actor = userId;
    final epoch = api.sessionEpoch;
    final sent = await queue.flush();
    if (actor == null || actor != userId || epoch != api.sessionEpoch) return;
    if (sent) recordsRevision++;
    if (sent || !onlyIfSent) await refresh();
  }

  Future<void> signOut({bool discardPending = false}) async {
    if (discardPending) await queue.clearOnSignOut();
    await client.auth.signOut();
    await queue.activate(null);
  }

  Future<void> refreshTaskReminders() async {
    final actor = userId;
    if (actor == null || !TaskReminders.instance.ready) return;
    final key = 'agrocic.reminders.$actor';
    if (prefs.getBool('$key.enabled') != true ||
        asJson(profile['notification_preferences'])['tasks'] == false) {
      await TaskReminders.instance.cancel(actor);
      return;
    }
    final epoch = api.sessionEpoch;
    try {
      final tasks = asList(await api.get('/me/task-reminders'));
      final recorded =
          queue.items
              .map((entry) => asJson(entry['body'])['task_id'])
              .whereType<String>()
              .toSet();
      await TaskReminders.instance.refresh(
        userId: actor,
        tasks: tasks.where((task) => !recorded.contains(task['id'])).toList(),
        intervalHours: prefs.getInt('$key.hours') ?? 6,
        total: prefs.getInt('$key.total') ?? 1,
        isCurrent: () => userId == actor && api.sessionEpoch == epoch,
      );
    } catch (_) {
      /* Keep existing reminders during a loss of connectivity. */
    }
  }

  Future<dynamic> downloaded(String path, {Object? offlineDefault}) async {
    final actor = userId;
    final epoch = api.sessionEpoch;
    if (actor == null) return api.get(path);
    final key = 'agrocic.download.$actor.$path';
    try {
      final data = await api.get(path);
      if (userId == actor && api.sessionEpoch == epoch) {
        try {
          await prefs.setString(key, jsonEncode(data));
        } catch (_) {
          /* Server data is still available. */
        }
      }
      return data;
    } catch (error) {
      if (userId != actor ||
          api.sessionEpoch != epoch ||
          !canRetryOffline(error)) {
        rethrow;
      }
      final saved = cachedDownload(path);
      if (saved != null) return saved;
      if (offlineDefault != null) return offlineDefault;
      rethrow;
    }
  }

  dynamic cachedDownload(String path) {
    final actor = userId;
    if (actor == null) return null;
    try {
      final value = prefs.getString('agrocic.download.$actor.$path');
      return value == null ? null : jsonDecode(value);
    } on FormatException {
      return null;
    }
  }

  Json _savedSummary(String actor, String id) {
    try {
      return asJson(
        jsonDecode(prefs.getString('agrocic.summary.$actor.$id') ?? '{}'),
      );
    } on FormatException {
      return {};
    }
  }

  void _loadCache(String id) {
    try {
      final cache = asJson(
        jsonDecode(prefs.getString('agrocic.cache.$id') ?? '{}'),
      );
      if (cache['user_id'] != id) return;
      profile = asJson(cache['profile']);
      crops =
          asList(cache['crops'])
              .where(
                (crop) =>
                    crop['owner_id'] == id ||
                    (crop['owner_id'] == null && profile['role'] == 'farmer'),
              )
              .toList();
      cropTypes = asList(cache['crop_types']);
      progress = asJson(cache['progress']);
      if (!crops.any((item) => item['id'] == selectedCropId)) {
        selectedCropId = crops.isEmpty ? null : crops.first['id'] as String;
      }
      if (selectedCropId case final activeId?) {
        summary = _savedSummary(id, activeId);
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
                  key.startsWith('agrocic.summary.$id.') ||
                  key.startsWith('agrocic.task_steps.$id.') ||
                  key.startsWith('agrocic.download.$id.'),
            )
            .toList()) {
      await prefs.remove(key);
    }
  }

  @override
  void dispose() {
    _syncTimer?.cancel();
    _clearPlanUpdates();
    _authSubscription?.cancel();
    queue.removeListener(notifyListeners);
    queue.dispose();
    api.dispose();
    super.dispose();
  }
}
