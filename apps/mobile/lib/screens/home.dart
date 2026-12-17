import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:uuid/uuid.dart';

import '../core/app_state.dart';
import '../core/field_images.dart';
import '../core/api.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../core/task_reminders.dart';
import '../widgets/parcel_banner.dart';
import '../widgets/ui.dart';
import 'crops.dart';
import 'profile.dart';
import 'learning.dart';
import 'parcel_services.dart';
import 'progress.dart';
import 'reports.dart';
import 'work.dart';

const _compactHomeWidth = 640.0;

enum _Section { home, apply, courses, progress, profile }

class AppShell extends StatefulWidget {
  const AppShell({super.key});
  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<AppShell> with WidgetsBindingObserver {
  static const destinations = [
    NavigationDestination(
      icon: Icon(Icons.home_outlined),
      selectedIcon: Icon(Icons.home_rounded),
      label: 'Inicio',
    ),
    NavigationDestination(
      icon: Icon(Icons.event_note_outlined),
      selectedIcon: Icon(Icons.event_note),
      label: 'Aplicar',
    ),
    NavigationDestination(
      icon: Icon(Icons.smart_display_outlined),
      selectedIcon: Icon(Icons.smart_display_rounded),
      label: 'Cursos',
      tooltip: 'Capacitaciones',
    ),
    NavigationDestination(
      icon: Icon(Icons.insights_outlined),
      selectedIcon: Icon(Icons.insights),
      label: 'Progreso',
    ),
    NavigationDestination(
      icon: Icon(Icons.person_outline),
      selectedIcon: Icon(Icons.person),
      label: 'Perfil',
    ),
  ];

  late final _header = _WorkspaceHeader(selectTab);
  final _selectedTab = ValueNotifier<int>(0);
  int get tab => _selectedTab.value;
  late final _bottomBar = RepaintBoundary(
    child: _WorkspaceNavigation(_selectedTab, selectTab),
  );
  int applyVisits = 0;
  bool sidebarExpanded = true;

  DateTime? lastVisit;
  String? visitUser;
  Future<void> recordVisit() async {
    if (!mounted) return;
    final app = context.read<AppState>();
    if (app.userId == null) return;
    final now = DateTime.now();
    if (visitUser == app.userId &&
        lastVisit != null &&
        now.difference(lastVisit!).inSeconds < 60) {
      return;
    }
    lastVisit = now;
    visitUser = app.userId;
    try {
      await app.client.rpc('record_account_visit');
    } catch (_) {
      lastVisit = null;
    }
  }

  void selectTab(int index) {
    unawaited(recordVisit());
    if (tab == index) return;
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      _selectedTab.value = index;
      if (index == _Section.apply.index) applyVisits++;
    });
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    TaskReminders.instance.deepLink.addListener(openReminder);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      unawaited(recordVisit());
      unawaited(openReminder());
      if (mounted) {
        final app = context.read<AppState>();
        if (app.profile.isNotEmpty) {
          unawaited(_prepareCovers(app));
        }
        for (final asset in [
          'leaf-report.webp',
          'field-aerial.webp',
          'tools.webp',
          'cafe.webp',
          'hero-farm.webp',
        ]) {
          unawaited(precacheImage(AssetImage('assets/images/$asset'), context));
        }
      }
    });
  }

  Future<void> _prepareCovers(AppState app) async {
    final actor = app.userId;
    if (app.guides == null) await app.loadGuides();
    if (!mounted || actor != app.userId) return;
    // Keep the first screen of thumbnails decoded, even on slower phones.
    for (final entry in (app.guides ?? <Json>[]).take(12)) {
      if (!mounted || actor != app.userId) return;
      if (entry['image_url'] case final String url) {
        await precacheImage(
          ResizeImage(FieldPhoto(app.photos, url), width: 160),
          context,
          onError: (_, _) {},
        );
      }
    }
  }

  @override
  void dispose() {
    _selectedTab.dispose();
    TaskReminders.instance.deepLink.removeListener(openReminder);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState value) {
    if (value == AppLifecycleState.resumed && mounted) {
      unawaited(recordVisit());
      final state = context.read<AppState>();
      if (state.queue.count > 0) state.sync();
      state.refreshTaskReminders();
    }
  }

  Future<void> openReminder() async {
    if (!mounted) return;
    final link = TaskReminders.instance.deepLink.value;
    if (link == null) return;
    TaskReminders.instance.deepLink.value = null;
    final app = context.read<AppState>();
    final user = app.userId;
    if (user != link['user_id'] ||
        !app.crops.any((crop) => crop['id'] == link['crop_id'])) {
      return;
    }
    final cropId = stringOf(link['crop_id']);
    try {
      final agenda = asJson(await app.downloaded('/crops/$cropId/agenda'));
      final task =
          asList(
            agenda['tasks'],
          ).where((task) => task['id'] == link['task_id']).firstOrNull;
      if (!mounted || app.userId != user) return;
      if (task == null) {
        showMessage(
          context,
          'Consulta la agenda para ver las labores vigentes.',
        );
        return;
      }
      await app.selectCrop(cropId);
      if (mounted && app.userId == user) {
        await pushPage(context, TaskDetailPage(task: task));
      }
    } catch (failure) {
      if (mounted && app.userId == user) {
        showMessage(context, errorMessage(failure));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    if (state.profile.isEmpty && state.error != null) {
      return Scaffold(
        appBar: AppBar(title: const Brand(small: true)),
        body: SafeArea(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 500),
              child: ListView(
                shrinkWrap: true,
                padding: fieldPagePadding,
                children: [
                  Icon(
                    Icons.manage_accounts_outlined,
                    size: 56,
                    color: context.agroColors.accent,
                  ),
                  const SizedBox(height: 22),
                  Text(
                    'No pudimos cargar tu espacio',
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.headlineMedium,
                  ),
                  gap,
                  ErrorPanel(state.error!),
                  gap,
                  Text(
                    'No necesitas crear otra cuenta. Si falta el perfil o la base de datos, el administrador debe completar la instalación de AgroCIC.',
                    style: TextStyle(color: context.agroColors.muted),
                  ),
                  const SizedBox(height: 24),
                  PrimaryButton(
                    'Volver a comprobar',
                    orange: true,
                    onPressed: state.refresh,
                  ),
                  smallGap,
                  TextButton(
                    onPressed: () async {
                      if (state.queue.count > 0 &&
                          !await confirmAction(
                            context,
                            title: 'Registros pendientes',
                            message:
                                'Los registros pendientes se conservan para cuando vuelvas a iniciar sesión con esta cuenta.',
                          )) {
                        return;
                      }
                      await state.signOut();
                    },
                    child: const Text('Cerrar sesión'),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    }
    final width = MediaQuery.sizeOf(context).width;
    final compactHome = width < _compactHomeWidth;
    final showSidebar = width >= 1024;
    final tabs = [
      HomeTab(onOpenApply: () => selectTab(_Section.apply.index)),
      WorkTab(refreshRevision: applyVisits),
      const CoursesTab(),
      ProgressTab(onCourses: () => selectTab(_Section.courses.index)),
      ProfileTab(onProgress: () => selectTab(_Section.progress.index)),
    ];
    final content = IndexedStack(
      key: ValueKey(state.userId),
      index: tab,
      children: [
        for (var index = 0; index < tabs.length; index++)
          TickerMode(
            enabled: tab == index,
            child: PrimaryScrollController.none(
              child: Center(
                child: ConstrainedBox(
                  constraints: BoxConstraints(maxWidth: 1120),
                  child: TabRefresh(child: tabs[index]),
                ),
              ),
            ),
          ),
      ],
    );
    return Scaffold(
      appBar: _header,
      extendBody: !showSidebar,
      body: SafeArea(
        bottom: false,
        child:
            showSidebar
                ? Row(
                  children: [
                    Padding(
                      padding: const EdgeInsets.fromLTRB(12, 4, 0, 12),
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(18),
                        child: NavigationRail(
                          extended: sidebarExpanded,
                          minExtendedWidth: 188,
                          leading: Padding(
                            padding: const EdgeInsets.all(8),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                if (sidebarExpanded) ...[
                                  Image.asset(
                                    'assets/images/logo-mark.webp',
                                    width: 30,
                                    height: 30,
                                  ),
                                  const SizedBox(width: 8),
                                  const Text(
                                    'AgroCIC',
                                    style: TextStyle(
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                ],
                                IconButton(
                                  tooltip:
                                      sidebarExpanded
                                          ? 'Colapsar barra lateral'
                                          : 'Expandir barra lateral',
                                  onPressed:
                                      () => setState(
                                        () =>
                                            sidebarExpanded = !sidebarExpanded,
                                      ),
                                  icon: Icon(
                                    sidebarExpanded
                                        ? Icons.keyboard_double_arrow_left
                                        : Icons.keyboard_double_arrow_right,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          scrollable: true,
                          backgroundColor: context.agroColors.surface,
                          indicatorColor: context.agroColors.softGreen,
                          selectedIndex: tab,
                          onDestinationSelected: selectTab,
                          destinations: [
                            for (final destination in destinations)
                              NavigationRailDestination(
                                icon: destination.icon,
                                selectedIcon: destination.selectedIcon,
                                label: Text(destination.label),
                              ),
                          ],
                        ),
                      ),
                    ),
                    Expanded(child: content),
                  ],
                )
                : content,
      ),
      floatingActionButton:
          tab != _Section.home.index || compactHome
              ? null
              : FloatingActionButton(
                tooltip: 'Reportar con foto',
                backgroundColor: context.agroColors.orange,
                foregroundColor: Theme.of(context).colorScheme.onSecondary,
                onPressed:
                    () =>
                        state.crop == null
                            ? openCropWizard(context)
                            : pushPage(
                              context,
                              const ReportFormPage(
                                kind: 'incident',
                                openCamera: true,
                              ),
                            ),
                child: const Icon(Icons.photo_camera_outlined, size: 28),
              ),
      bottomNavigationBar: showSidebar ? null : _bottomBar,
    );
  }
}

class _WorkspaceNavigation extends StatelessWidget {
  const _WorkspaceNavigation(this.selected, this.selectTab);
  final ValueNotifier<int> selected;
  final ValueChanged<int> selectTab;
  @override
  Widget build(BuildContext context) {
    final compact = MediaQuery.sizeOf(context).width < _compactHomeWidth;
    final colors = context.agroColors;
    final dark = Theme.of(context).brightness == Brightness.dark;
    const shape = StadiumBorder();
    // Keep scrolling text from showing through the gap below the pill.
    return Stack(
      children: [
        Positioned.fill(
          child: IgnorePointer(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [
                    colors.background.withValues(alpha: 0),
                    colors.background.withValues(alpha: .84),
                    colors.background,
                  ],
                  stops: const [0, .27, .74],
                ),
              ),
            ),
          ),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(fieldInset, 20, fieldInset, 12),
            child: Center(
              heightFactor: 1,
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 640),
                child: DecoratedBox(
                  decoration: ShapeDecoration(
                    shape: shape,
                    shadows: [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: dark ? .42 : .15),
                        blurRadius: 18,
                        offset: const Offset(0, 4),
                      ),
                      const BoxShadow(color: Color(0x10000000), blurRadius: 5),
                    ],
                  ),
                  child: Material(
                    color: dark ? colors.elevated : colors.surface,
                    shape: StadiumBorder(
                      side: BorderSide(
                        color: colors.border.withValues(alpha: dark ? 1 : .75),
                      ),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: ValueListenableBuilder<int>(
                      valueListenable: selected,
                      builder:
                          (_, tab, _) => NavigationBar(
                            backgroundColor: Colors.transparent,
                            elevation: 0,
                            height: compact ? 66 : 70,
                            indicatorColor: Colors.transparent,
                            animationDuration: const Duration(
                              milliseconds: 160,
                            ),
                            selectedIndex: tab,
                            onDestinationSelected: selectTab,
                            destinations: [
                              for (final item in _AppShellState.destinations)
                                NavigationDestination(
                                  icon: item.icon,
                                  label: item.label,
                                  tooltip: item.tooltip,
                                  selectedIcon: Container(
                                    width: 42,
                                    height: 30,
                                    alignment: Alignment.center,
                                    decoration: ShapeDecoration(
                                      shape: const StadiumBorder(),
                                      color: colors.softGreen,
                                    ),
                                    child: item.selectedIcon ?? item.icon,
                                  ),
                                ),
                            ],
                          ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _WorkspaceHeader extends StatelessWidget implements PreferredSizeWidget {
  const _WorkspaceHeader(this.selectTab);
  final ValueChanged<int> selectTab;
  @override
  Size get preferredSize => const Size.fromHeight(58);
  @override
  Widget build(BuildContext context) {
    final (fullName, coins, dark) = context.select(
      (AppState s) => (
        stringOf(s.profile['full_name']),
        s.progress['available_coins'] ?? s.progress['points'] ?? 0,
        s.darkMode,
      ),
    );
    final state = context.read<AppState>();
    final name = fullName.trim().split(RegExp(r'\s+')).first;
    final width = MediaQuery.sizeOf(context).width;
    final showSidebar = width >= 1024;
    return AppBar(
      toolbarHeight: preferredSize.height,
      titleSpacing: fieldInset,
      title: Text(
        name.isNotEmpty ? 'Hola, $name' : 'AgroCIC',
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(
          fontSize: width < 360 ? 17 : 20,
          fontWeight: FontWeight.w800,
        ),
      ),
      actions: [
        if (width < 350)
          IconButton(
            tooltip: 'Ver progreso, $coins monedas',
            onPressed: () => selectTab(_Section.progress.index),
            icon: Icon(
              Icons.monetization_on_outlined,
              color: context.agroColors.orange,
            ),
          )
        else
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: TextButton.icon(
              onPressed: () => selectTab(_Section.progress.index),
              icon: Icon(
                Icons.monetization_on_outlined,
                size: 18,
                color: context.agroColors.orange,
              ),
              label: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 52),
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(
                    '$coins',
                    style: TextStyle(
                      color: context.agroColors.orange,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ),
              style: TextButton.styleFrom(
                backgroundColor: context.agroColors.orange.withValues(
                  alpha: .14,
                ),
                shape: const StadiumBorder(),
                padding: const EdgeInsets.symmetric(horizontal: 8),
              ),
            ),
          ),
        IconButton(
          tooltip: dark ? 'Activar modo claro' : 'Activar modo oscuro',
          onPressed: () => state.setDarkMode(!dark),
          icon: Icon(
            dark ? Icons.light_mode_outlined : Icons.dark_mode_outlined,
          ),
        ),
        IconButton(
          tooltip: 'Notificaciones',
          onPressed: () => pushPage(context, const NotificationsPage()),
          icon: const Icon(Icons.notifications_none),
        ),
        PopupMenuButton<String>(
          tooltip: 'Mi cuenta',
          onSelected: (action) {
            if (action == 'profile') {
              selectTab(_Section.profile.index);
            } else {
              signOutFromWorkspace(context);
            }
          },
          itemBuilder:
              (context) => const [
                PopupMenuItem(value: 'profile', child: Text('Ver perfil')),
                PopupMenuItem(value: 'logout', child: Text('Cerrar sesión')),
              ],
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const ProfileAvatar(size: 32),
                if (showSidebar) ...[
                  const SizedBox(width: 8),
                  ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 150),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          stringOf(state.profile['full_name'], 'Mi cuenta'),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 14,
                            height: 1.15,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const Text(
                          'Agricultor',
                          maxLines: 1,
                          style: TextStyle(fontSize: 12, height: 1.15),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 6),
                ],
                if (showSidebar) const Icon(Icons.expand_more, size: 16),
              ],
            ),
          ),
        ),
        const SizedBox(width: 6),
      ],
    );
  }
}

class HomeTab extends StatefulWidget {
  const HomeTab({super.key, this.onOpenApply});
  final VoidCallback? onOpenApply;
  @override
  State<HomeTab> createState() => _HomeTabState();
}

class _HomeTabState extends State<HomeTab> {
  bool savingVisit = false;

  Future<void> saveVisit(Json crop) async {
    if (savingVisit) return;
    setState(() => savingVisit = true);
    final app = context.read<AppState>();
    final cropId = crop['id'] as String;
    try {
      final record = await app.queue.save(
        path: '/crops/$cropId/reports',
        cropId: cropId,
        body: {
          'id': const Uuid().v4(),
          'kind': 'visit',
          'title': 'Visita sin novedades',
          'observed_at': DateTime.now().toUtc().toIso8601String(),
          'details': {'no_new_changes_observed': true},
        },
      );
      if (!record.queued) await app.refresh();
      if (mounted) {
        showMessage(
          context,
          record.queued
              ? 'Visita guardada en este dispositivo.'
              : 'Visita sin novedades registrada.',
        );
      }
    } catch (error) {
      if (mounted) showMessage(context, errorMessage(error));
    } finally {
      if (mounted) setState(() => savingVisit = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final crop = state.crop;
    if (crop == null) {
      return ListView(
        padding: fieldTabPadding(context),
        children: [
          if (state.error != null) ...[
            ErrorPanel(state.error!, onRetry: state.refresh),
            gap,
          ],
          const FirstParcel(),
          const _HomeGuides(),
        ],
      );
    }
    final information = asJson(
      crop['information'] ?? state.summary['information'],
    );
    final missing = information['missing'] as List? ?? [];
    final completed = (information['completed'] as num? ?? 0).toInt();
    final total = (information['total'] as num? ?? 0).toInt();
    final tasks =
        asList(state.summary['tasks'])
            .where(
              (task) =>
                  task['status'] == 'pending' || task['status'] == 'partial',
            )
            .take(2)
            .toList();
    final lastReport = asList(state.summary['reports']).firstOrNull;
    final compact = MediaQuery.sizeOf(context).width < _compactHomeWidth;
    final weather = ParcelWeatherCard(
      key: ValueKey((crop['id'], crop['latitude'], crop['longitude'])),
      crop: crop,
      compact: compact,
    );
    final reportHistory = ActionRow(
      icon: Icons.history,
      title: 'Historial de reportes',
      subtitle:
          lastReport == null
              ? 'Aún no hay reportes guardados'
              : 'Última observación · ${dateLabel(lastReport['observed_at'])}',
      compact: compact,
      onTap: () => pushPage(context, const ReportsPage()),
    );
    final primary = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Surface(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SectionTitle('¿Cómo está tu parcela hoy?'),
              dailyActions(crop),
            ],
          ),
        ),
        const _HomeGuides(),
      ],
    );
    final parcelDetails = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        weather,
        SectionTitle(
          'Ficha del cultivo',
          trailing: TextButton(
            onPressed: () => pushPage(context, const CropDetailsPage()),
            child: const Text('Editar'),
          ),
        ),
        Surface(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              dataRow(
                Icons.eco_outlined,
                'Cultivo',
                stringOf(asJson(crop['crop_type'])['name']),
              ),
              dataRow(
                Icons.landscape_outlined,
                'Parcela',
                stringOf(crop['name']),
              ),
              dataRow(
                Icons.place_outlined,
                'Ubicación',
                stringOf(crop['location_label'], 'Por completar'),
              ),
              dataRow(
                Icons.calendar_today_outlined,
                'Inicio',
                crop['planted_at'] == null
                    ? 'Por completar'
                    : dateLabel(crop['planted_at']),
              ),
              dataRow(
                Icons.spa_outlined,
                'Etapa',
                stageLabels[crop['stage']] ?? 'Por confirmar',
              ),
              dataRow(
                Icons.straighten_outlined,
                'Superficie',
                crop['area_ha'] == null
                    ? 'Por completar'
                    : '${crop['area_ha']} ha',
              ),
            ],
          ),
        ),
        gap,
        reportHistory,
        if (tasks.isNotEmpty) ...[
          const SectionTitle('Próximas tareas'),
          for (final task in tasks) ...[
            ActionRow(
              icon: Icons.event_note,
              title: stringOf(task['title']),
              subtitle: dateLabel(task['due_at']),
              onTap: widget.onOpenApply,
            ),
            smallGap,
          ],
        ],
      ],
    );
    return LayoutBuilder(
      builder: (context, constraints) {
        return ListView(
          padding: fieldTabPadding(context),
          children: [
            ParcelBanner(
              crop: crop,
              parcels: state.crops,
              onSelect: state.selectCrop,
              onAdd: () => openCropWizard(context),
              compact: compact,
              footer:
                  total > 0
                      ? LayoutBuilder(
                        builder: (context, constraints) {
                          final progress = Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Text(
                                'Ficha de la parcela · $completed de $total datos',
                                style: TextStyle(
                                  color: Colors.white,
                                  fontWeight: FontWeight.w700,
                                  fontSize: compact ? 12 : null,
                                ),
                              ),
                              const SizedBox(height: 6),
                              LinearProgressIndicator(
                                value: (completed / total).clamp(0.0, 1.0),
                                backgroundColor: const Color(0x58FFFFFF),
                                color: const Color(0xFFA0ED67),
                                borderRadius: BorderRadius.circular(6),
                                semanticsLabel:
                                    'Datos de la parcela completados',
                              ),
                            ],
                          );
                          if (missing.isEmpty && !compact) return progress;
                          final button = ParcelBannerButton(
                            label:
                                missing.isEmpty
                                    ? 'Ver ficha'
                                    : 'Completar ficha',
                            compact: compact,
                            onPressed:
                                () =>
                                    pushPage(context, const CropOverviewPage()),
                          );
                          return constraints.maxWidth >= (compact ? 245 : 450)
                              ? Row(
                                children: [
                                  Expanded(child: progress),
                                  const SizedBox(width: 12),
                                  button,
                                ],
                              )
                              : Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [progress, smallGap, button],
                              );
                        },
                      )
                      : null,
            ),
            if (state.error != null)
              ErrorPanel(state.error!, onRetry: state.refresh),
            if (state.queue.count > 0) ...[
              gap,
              ActionRow(
                icon: Icons.cloud_upload_outlined,
                title: '${state.queue.count} registro(s) pendiente(s)',
                subtitle:
                    state.queue.busy
                        ? 'Sincronizando…'
                        : 'Guardados en este dispositivo',
                orange: true,
                onTap: () => pushPage(context, const SyncPage()),
              ),
            ],
            if (compact) ...[
              smallGap,
              weather,
              Row(
                children: [
                  Expanded(
                    child: Text(
                      '¿Qué observaste hoy?',
                      style: Theme.of(context).textTheme.titleLarge,
                    ),
                  ),
                  IconButton(
                    tooltip: 'Reportar con foto',
                    style: IconButton.styleFrom(
                      backgroundColor: context.agroColors.softOrange,
                      foregroundColor: context.agroColors.orange,
                    ),
                    onPressed:
                        () => pushPage(
                          context,
                          const ReportFormPage(
                            kind: 'incident',
                            openCamera: true,
                          ),
                        ),
                    icon: const Icon(Icons.photo_camera_outlined),
                  ),
                ],
              ),
              dailyActions(crop, compact: true),
              const SizedBox(height: 8),
              reportHistory,
              if (tasks.isNotEmpty) ...[
                const SizedBox(height: 5),
                ActionRow(
                  icon: Icons.event_note_outlined,
                  title: 'Próximas tareas',
                  subtitle: 'Ver labores pendientes',
                  compact: true,
                  onTap: widget.onOpenApply,
                ),
              ],
              const _HomeGuides(),
            ] else ...[
              gap,
              if (constraints.maxWidth >= 820)
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(flex: 3, child: primary),
                    const SizedBox(width: 20),
                    Expanded(flex: 2, child: parcelDetails),
                  ],
                )
              else ...[
                primary,
                parcelDetails,
              ],
            ],
          ],
        );
      },
    );
  }

  Widget dailyActions(Json crop, {bool compact = false}) => LayoutBuilder(
    builder: (context, constraints) {
      const spacing = 8.0;
      final columns = constraints.maxWidth >= 640 ? 4 : 2;
      final width = (constraints.maxWidth - (columns - 1) * spacing) / columns;
      return Wrap(
        spacing: spacing,
        runSpacing: spacing,
        children: [
          for (final action in [
            HomeActionCard(
              title: compact ? 'Estado de la parcela' : 'Estado de mi parcela',
              compact: compact,
              image: 'field-aerial.webp',
              onTap:
                  () => pushPage(context, const ReportFormPage(kind: 'plot')),
            ),
            HomeActionCard(
              title: compact ? 'Estado del cultivo' : 'Estado de mi cultivo',
              compact: compact,
              image: cropImage(crop),
              onTap:
                  () => pushPage(context, const ReportFormPage(kind: 'crop')),
            ),
            HomeActionCard(
              title: compact ? 'Reportar incidencia' : 'Reportar incidencias',
              compact: compact,
              icon: Icons.photo_camera_outlined,
              image: 'leaf-report.webp',
              orange: true,
              onTap:
                  () =>
                      pushPage(context, const ReportFormPage(kind: 'incident')),
            ),
            HomeActionCard(
              title: savingVisit ? 'Guardando visita…' : 'Sin novedades',
              compact: compact,
              icon: Icons.task_alt,
              onTap: () => saveVisit(crop),
            ),
          ])
            SizedBox(width: width, child: action),
        ],
      );
    },
  );

  Widget dataRow(IconData icon, String label, String value) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 7),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 17, color: context.agroColors.muted),
        const SizedBox(width: 8),
        Expanded(
          flex: 2,
          child: Text(label, style: TextStyle(color: context.agroColors.muted)),
        ),
        const SizedBox(width: 8),
        Expanded(
          flex: 3,
          child: Text(
            value,
            style: const TextStyle(fontWeight: FontWeight.w600),
          ),
        ),
      ],
    ),
  );
}

class _HomeGuides extends StatelessWidget {
  const _HomeGuides();

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const SizedBox(height: 4),
      Row(
        children: [
          Expanded(
            child: Text(
              'Descubre y reporta',
              style: Theme.of(context).textTheme.titleLarge,
            ),
          ),
          IconButton(
            tooltip: 'Buscar guías',
            icon: const Icon(Icons.search),
            onPressed:
                () => pushPage(
                  context,
                  const ParcelServicePage(openSearch: true),
                ),
          ),
          IconButton(
            tooltip: 'Guías favoritas',
            icon: const Icon(Icons.star_border_rounded),
            onPressed:
                () => pushPage(
                  context,
                  const ParcelServicePage(favoritesOnly: true),
                ),
          ),
        ],
      ),
      const SizedBox(height: 4),
      const GuideBanners(),
    ],
  );
}

class HomeActionCard extends StatelessWidget {
  const HomeActionCard({
    super.key,
    required this.title,
    required this.onTap,
    this.image,
    this.icon,
    this.orange = false,
    this.compact = false,
  });

  final String title;
  final VoidCallback onTap;
  final String? image;
  final IconData? icon;
  final bool orange;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final colors = context.agroColors;
    final accent = orange ? colors.orange : colors.accent;
    return Surface(
      padding: compact ? EdgeInsets.zero : const EdgeInsets.all(6),
      onTap: onTap,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ClipRRect(
            borderRadius:
                compact
                    ? const BorderRadius.vertical(top: Radius.circular(10))
                    : BorderRadius.circular(10),
            child: AspectRatio(
              aspectRatio: compact ? 2.1 : 4 / 3,
              child:
                  image == null
                      ? ColoredBox(
                        color: accent.withValues(alpha: .12),
                        child: Icon(icon, color: accent, size: 44),
                      )
                      : Image.asset(
                        'assets/images/$image',
                        fit: BoxFit.cover,
                        excludeFromSemantics: true,
                      ),
            ),
          ),
          if (!compact) const SizedBox(height: 6),
          Container(
            alignment: Alignment.center,
            constraints: BoxConstraints(
              minHeight:
                  compact
                      ? 12 + MediaQuery.textScalerOf(context).scale(12.5) * 2.4
                      : 48,
            ),
            padding: const EdgeInsets.symmetric(vertical: 5, horizontal: 4),
            decoration: BoxDecoration(
              color: accent.withValues(alpha: .12),
              borderRadius:
                  compact
                      ? const BorderRadius.vertical(bottom: Radius.circular(10))
                      : BorderRadius.circular(8),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                if (compact && image != null && icon != null) ...[
                  Icon(icon, size: 16, color: accent),
                  const SizedBox(width: 4),
                ],
                Flexible(
                  child: Text(
                    title,
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.labelLarge?.copyWith(
                      color: colors.text,
                      height: 1.2,
                      fontSize: compact ? 12.5 : null,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class ParcelWeatherCard extends StatefulWidget {
  const ParcelWeatherCard({
    super.key,
    required this.crop,
    this.compact = false,
  });
  final Json crop;
  final bool compact;

  @override
  State<ParcelWeatherCard> createState() => _ParcelWeatherCardState();
}

class _ParcelWeatherCardState extends State<ParcelWeatherCard> {
  Future<dynamic>? weather;
  Timer? updates;
  late final app = context.read<AppState>();

  String get path {
    final crop = widget.crop;
    return '/crops/${crop['id']}/weather?location=${crop['latitude']},${crop['longitude']}';
  }

  @override
  void initState() {
    super.initState();
    if (widget.crop['latitude'] != null && widget.crop['longitude'] != null) {
      app.refreshers.add(refreshReading);
      weather = load();
      updates = Timer.periodic(const Duration(minutes: 2), (_) {
        if (mounted && TickerMode.valuesOf(context).enabled) refreshReading();
      });
    }
  }

  Future<dynamic> load() => context.read<AppState>().downloaded(path);

  Future<void> refreshReading() async {
    if (!mounted) return;
    setState(() => weather = load());
    try {
      await weather;
    } catch (_) {
      /* Keep the last available reading. */
    }
  }

  @override
  void dispose() {
    if (weather != null) app.refreshers.remove(refreshReading);
    updates?.cancel();
    super.dispose();
  }

  static const metrics = [
    ('Lluvia', 'precipitation', 'mm', Icons.umbrella_outlined),
    ('Viento', 'wind_speed_10m', 'km/h', Icons.air),
    ('Humedad', 'relative_humidity_2m', '%', Icons.water_drop_outlined),
  ];

  @override
  Widget build(BuildContext context) => Surface(
    padding:
        widget.compact
            ? const EdgeInsets.symmetric(horizontal: 10, vertical: 8)
            : const EdgeInsets.all(14),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!widget.compact || weather == null)
          Row(
            children: [
              Icon(Icons.cloud_outlined, color: context.agroColors.accent),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Clima de la parcela',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
            ],
          ),
        if (!widget.compact || weather == null) smallGap,
        if (weather == null) ...[
          const Text(
            'Añade la ubicación para consultar el clima de tu parcela.',
          ),
          smallGap,
          OutlinedButton(
            onPressed: () => pushPage(context, const CropDetailsPage()),
            child: const Text('Completar ubicación'),
          ),
        ] else
          FutureBuilder<dynamic>(
            future: weather,
            initialData: context.read<AppState>().cachedDownload(path),
            builder: (context, snapshot) {
              final data = asJson(snapshot.data);
              final current = asJson(data['current']);
              final units = asJson(data['units']);
              final fetched = DateTime.tryParse(stringOf(data['fetched_at']));
              final age =
                  fetched == null ? null : DateTime.now().difference(fetched);
              final readTime =
                  fetched == null
                      ? null
                      : TimeOfDay.fromDateTime(
                        fetched.toLocal(),
                      ).format(context);
              if (current['temperature_2m'] is! num ||
                  (age != null && age >= const Duration(hours: 24))) {
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'El clima aparecerá cuando se reciba una lectura de la parcela.',
                    ),
                  ],
                );
              }
              final stale =
                  data['stale'] == true ||
                  snapshot.hasError ||
                  (age != null && age >= const Duration(minutes: 10));
              String reading(String key, String unit) =>
                  current[key] == null
                      ? '—'
                      : '${current[key]} ${units[key] ?? unit}';
              if (widget.compact) {
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    LayoutBuilder(
                      builder: (context, constraints) {
                        final scaledWidth =
                            MediaQuery.textScalerOf(context).scale(12) / 12;
                        final inline =
                            constraints.maxWidth >= 292 * scaledWidth;
                        final temperature = Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              Icons.wb_cloudy_outlined,
                              size: 24,
                              color: context.agroColors.accent,
                            ),
                            const SizedBox(width: 5),
                            Flexible(
                              child: Text(
                                reading('temperature_2m', '°C'),
                                style: TextStyle(
                                  fontSize: 20,
                                  fontWeight: FontWeight.w800,
                                  color: context.agroColors.accent,
                                ),
                              ),
                            ),
                          ],
                        );
                        final details = Row(
                          children: [
                            for (final metric in metrics)
                              Expanded(
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 5,
                                  ),
                                  decoration: BoxDecoration(
                                    border: Border(
                                      left: BorderSide(
                                        color: context.agroColors.border,
                                      ),
                                    ),
                                  ),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Wrap(
                                        spacing: 3,
                                        crossAxisAlignment:
                                            WrapCrossAlignment.center,
                                        children: [
                                          Icon(
                                            metric.$4,
                                            size: 12,
                                            color: context.agroColors.muted,
                                          ),
                                          Text(
                                            metric.$1,
                                            style: TextStyle(
                                              fontSize: 10,
                                              color: context.agroColors.muted,
                                            ),
                                          ),
                                        ],
                                      ),
                                      Text(
                                        reading(metric.$2, metric.$3),
                                        style: const TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w800,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                          ],
                        );
                        return inline
                            ? Row(
                              children: [
                                SizedBox(
                                  width: 101 * scaledWidth,
                                  child: temperature,
                                ),
                                const SizedBox(width: 6),
                                Expanded(child: details),
                              ],
                            )
                            : Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                temperature,
                                const SizedBox(height: 6),
                                details,
                              ],
                            );
                      },
                    ),
                    const SizedBox(height: 4),
                    Text(
                      [
                        'Open-Meteo',
                        if (readTime != null) readTime,
                        if (stale) 'Última lectura',
                      ].join(' · '),
                      style: TextStyle(
                        fontSize: 11,
                        color: context.agroColors.muted,
                      ),
                    ),
                  ],
                );
              }
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    reading('temperature_2m', '°C'),
                    style: Theme.of(context).textTheme.headlineMedium?.copyWith(
                      color: context.agroColors.accent,
                    ),
                  ),
                  Text(
                    stale ? 'Última lectura disponible' : 'Temperatura actual',
                  ),
                  gap,
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final metric in metrics)
                        Chip(
                          label: Text(
                            '${metric.$1} · ${reading(metric.$2, metric.$3)}',
                          ),
                        ),
                    ],
                  ),
                  smallGap,
                  Text(
                    fetched == null
                        ? 'Open-Meteo'
                        : 'Open-Meteo · ${dateLabel(fetched.toIso8601String())} · $readTime',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ],
              );
            },
          ),
      ],
    ),
  );
}
