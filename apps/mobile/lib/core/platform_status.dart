import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:url_launcher/url_launcher.dart';

import 'config.dart';

class PlatformStatus extends ChangeNotifier with WidgetsBindingObserver {
  PlatformStatus(this._client);
  final SupabaseClient _client;
  RealtimeChannel? _channel;
  StreamSubscription<RemoteMessage>? _opened;
  StreamSubscription<RemoteMessage>? _received;
  bool _closed = false;
  int _request = 0;
  int? _installedVersion;
  int? _availableVersion;
  String? _landingUrl;
  int? _dismissedVersion;
  bool maintenance = false;
  String maintenanceMessage =
      'AgroCIC está en mantenimiento. Por favor, vuelve más tarde.';

  bool get _isWindows => defaultTargetPlatform == TargetPlatform.windows;

  bool get hasUpdate =>
      !kIsWeb &&
      (defaultTargetPlatform == TargetPlatform.android || _isWindows) &&
      _installedVersion != null &&
      _availableVersion != null &&
      _availableVersion! > _installedVersion! &&
      _availableVersion != _dismissedVersion &&
      _landingUrl != null;

  void start() {
    WidgetsBinding.instance.addObserver(this);
    _channel = _client
        .channel('landing-platform-status')
        .onPostgresChanges(
          event: PostgresChangeEvent.update,
          schema: 'public',
          table: 'landing_settings',
          callback: (_) => unawaited(refresh()),
        )
        .subscribe((status, _) {
          if (status == RealtimeSubscribeStatus.subscribed) {
            unawaited(refresh());
          }
        });
    unawaited(refresh());
    unawaited(_readBuild());
    unawaited(_push());
  }

  Future<void> _readBuild() async {
    try {
      final info = await PackageInfo.fromPlatform();
      _installedVersion = int.tryParse(info.buildNumber);
      if (!_closed) notifyListeners();
    } catch (_) {
      // A platform without package metadata cannot compare installed versions.
    }
  }

  Future<void> refresh() async {
    final request = ++_request;
    final versionFields = _isWindows && !kIsWeb
        ? 'windows_version_code'
        : 'download_enabled,android_version_code,landing_url';
    try {
      final row = await _client
          .from('landing_settings')
          .select('maintenance,maintenance_message,$versionFields')
          .eq('id', true)
          .maybeSingle()
          .timeout(const Duration(seconds: 8));
      if (_closed || request != _request || row == null) return;
      maintenance = row['maintenance'] == true;
      final message = row['maintenance_message'] as String?;
      if (message != null && message.trim().isNotEmpty) {
        maintenanceMessage = message;
      }
      if (_isWindows && !kIsWeb) {
        _availableVersion = (row['windows_version_code'] as num?)?.toInt();
        _landingUrl = Uri.tryParse(AppConfig.apiUrl)?.resolve('/').toString();
      } else {
        _availableVersion = row['download_enabled'] == true
            ? (row['android_version_code'] as num?)?.toInt()
            : null;
        _landingUrl = row['landing_url'] as String?;
      }
      notifyListeners();
    } catch (_) {
      // Keep the last confirmed status when a refresh cannot reach Supabase.
    }
  }

  void dismissUpdate() {
    _dismissedVersion = _availableVersion;
    notifyListeners();
  }

  Future<void> openUpdate() async {
    final base = Uri.tryParse(_landingUrl ?? '');
    if (base == null ||
        base.scheme != 'https' ||
        base.host.isEmpty ||
        _availableVersion == null) {
      return;
    }
    final target = base.replace(
      queryParameters: {
        ...base.queryParameters,
        'actualizacion': '$_availableVersion',
        if (_isWindows) 'plataforma': 'windows',
      },
      fragment: 'contenido',
    );
    await launchUrl(target, mode: LaunchMode.externalApplication);
  }

  Future<void> _push() async {
    const apiKey = String.fromEnvironment('FIREBASE_ANDROID_API_KEY');
    const appId = String.fromEnvironment('FIREBASE_ANDROID_APP_ID');
    const sender = String.fromEnvironment('FIREBASE_MESSAGING_SENDER_ID');
    const project = String.fromEnvironment('FIREBASE_PROJECT_ID');
    if (kIsWeb ||
        defaultTargetPlatform != TargetPlatform.android ||
        [apiKey, appId, sender, project].any((value) => value.isEmpty)) {
      return;
    }
    try {
      if (Firebase.apps.isEmpty) {
        await Firebase.initializeApp(
          options: const FirebaseOptions(
            apiKey: apiKey,
            appId: appId,
            messagingSenderId: sender,
            projectId: project,
          ),
        );
      }
      if (_closed) return;
      final messaging = FirebaseMessaging.instance;
      _received = FirebaseMessaging.onMessage.listen((message) {
        if (message.data['type'] == 'agrocic_android_release') {
          unawaited(refresh());
        }
      });
      _opened = FirebaseMessaging.onMessageOpenedApp.listen(
        (message) => unawaited(_openMessage(message)),
      );
      final first = await messaging.getInitialMessage();
      if (first != null) unawaited(_openMessage(first));
      final consent = await messaging.requestPermission();
      if (consent.authorizationStatus == AuthorizationStatus.authorized ||
          consent.authorizationStatus == AuthorizationStatus.provisional) {
        await messaging.subscribeToTopic('agrocic_android_releases');
      }
    } catch (_) {
      // In-app updates continue through Supabase when push is unavailable.
    }
  }

  Future<void> _openMessage(RemoteMessage message) async {
    if (message.data['type'] != 'agrocic_android_release' || _closed) return;
    await refresh();
    if (hasUpdate) await openUpdate();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) unawaited(refresh());
  }

  @override
  void dispose() {
    _closed = true;
    WidgetsBinding.instance.removeObserver(this);
    final channel = _channel;
    if (channel != null) unawaited(_client.removeChannel(channel));
    unawaited(_opened?.cancel());
    unawaited(_received?.cancel());
    super.dispose();
  }
}
