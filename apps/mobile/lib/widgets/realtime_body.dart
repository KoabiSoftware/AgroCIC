import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../core/app_state.dart';
import 'ui.dart';

class RealtimeBody extends StatefulWidget {
  const RealtimeBody({
    super.key,
    required this.load,
    required this.builder,
    required this.table,
    this.accountScoped = false,
    this.revision = 0,
    this.initialData,
    this.loadingView,
    this.onPullToRefresh,
  });
  final String table;
  final bool accountScoped;
  final int revision;
  final Object? initialData;
  final Widget? loadingView;
  final VoidCallback? onPullToRefresh;
  final Future<dynamic> Function() load;
  final Widget Function(dynamic data, VoidCallback reload) builder;

  @override
  State<RealtimeBody> createState() => _RealtimeBodyState();
}

class _RealtimeBodyState extends State<RealtimeBody>
    with WidgetsBindingObserver {
  late final AppState _state;
  RealtimeChannel? _channel;
  String? _userId;
  int _revision = 0;

  @override
  void initState() {
    super.initState();
    _state = context.read<AppState>();
    _userId = _state.userId;
    WidgetsBinding.instance.addObserver(this);
    if (_state.client.auth.currentSession == null) return;
    _channel = _state.client
        .channel('${widget.table}-${identityHashCode(this)}')
        .onPostgresChanges(
          event:
              widget.accountScoped
                  ? PostgresChangeEvent.all
                  : PostgresChangeEvent.update,
          schema: 'public',
          table: widget.table,
          filter:
              widget.accountScoped
                  ? PostgresChangeFilter(
                    type: PostgresChangeFilterType.eq,
                    column: 'user_id',
                    value: _userId,
                  )
                  : null,
          callback: (_) => _refresh(),
        )
        .subscribe((status, _) {
          if (status == RealtimeSubscribeStatus.subscribed) _refresh();
        });
  }

  void _refresh() {
    if (mounted && _userId == _state.userId) setState(() => _revision++);
  }

  @override
  void didUpdateWidget(RealtimeBody oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.revision != widget.revision) _revision++;
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _refresh();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    final channel = _channel;
    if (channel != null) unawaited(_state.client.removeChannel(channel));
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (context.select((AppState state) => state.userId) != _userId) {
      return const SizedBox.shrink();
    }
    return RemoteBody(
      load: widget.load,
      builder: widget.builder,
      revision: _revision,
      keepData:
          widget.initialData != null ||
          widget.loadingView != null ||
          widget.table == 'learning_revision',
      initialData: widget.initialData,
      loadingView: widget.loadingView,
      onPullToRefresh: widget.onPullToRefresh,
    );
  }
}
