import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:uuid/uuid.dart';

import '../core/app_state.dart';
import '../core/api.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../core/task_reminders.dart';
import '../widgets/ui.dart';
import 'crops.dart';
import 'profile.dart';
import 'parcel_services.dart';
import 'progress.dart';
import 'reports.dart';
import 'work.dart';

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

  int tab = 0;
  int applyVisits = 0;
  bool sidebarExpanded = true;

  void selectTab(int index) {
    if (tab == index) return;
    setState(() {
      tab = index;
      if (index == 1) applyVisits++;
    });
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    TaskReminders.instance.deepLink.addListener(openReminder);
    WidgetsBinding.instance.addPostFrameCallback((_) => openReminder());
  }

  @override
  void dispose() {
    TaskReminders.instance.deepLink.removeListener(openReminder);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState value) {
    if (value == AppLifecycleState.resumed && mounted) {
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
                padding: const EdgeInsets.all(24),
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
    final showSidebar = state.profile['role'] == 'farmer' && width >= 1024;
    final points = state.progress['points'] ?? 0;
    final tabs = [
      const HomeTab(),
      WorkTab(refreshRevision: applyVisits),
      const ProgressTab(),
      const ProfileTab(),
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
                  constraints: BoxConstraints(
                    maxWidth: index == 0 ? 1120 : 1000,
                  ),
                  child: tabs[index],
                ),
              ),
            ),
          ),
      ],
    );
    return Scaffold(
      appBar: AppBar(
        toolbarHeight: showSidebar ? 66 : null,
        title: Text(
          showSidebar ? destinations[tab].label : 'AgroCIC',
          style: const TextStyle(fontWeight: FontWeight.w800),
        ),
        actions: [
          if (width < 380)
            IconButton(
              tooltip: 'Ver progreso, $points puntos',
              onPressed: () => selectTab(2),
              icon: Icon(Icons.eco_outlined, color: context.agroColors.orange),
            )
          else
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 12),
              child: TextButton.icon(
                onPressed: () => selectTab(2),
                icon: Icon(
                  Icons.eco_outlined,
                  size: 18,
                  color: context.agroColors.orange,
                ),
                label: Text(
                  '$points pts',
                  style: TextStyle(color: context.agroColors.orange),
                ),
                style: TextButton.styleFrom(
                  backgroundColor: context.agroColors.orange.withValues(
                    alpha: .14,
                  ),
                  shape: const StadiumBorder(),
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                ),
              ),
            ),
          IconButton(
            tooltip:
                state.darkMode ? 'Activar modo claro' : 'Activar modo oscuro',
            onPressed: () => state.setDarkMode(!state.darkMode),
            icon: Icon(
              state.darkMode
                  ? Icons.light_mode_outlined
                  : Icons.dark_mode_outlined,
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
                selectTab(3);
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
                  const Icon(Icons.expand_more, size: 16),
                ],
              ),
            ),
          ),
          const SizedBox(width: 6),
        ],
      ),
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
          tab == 0 && state.crop != null
              ? FloatingActionButton(
                tooltip: 'Reportar con foto',
                backgroundColor: context.agroColors.orange,
                foregroundColor: Theme.of(context).colorScheme.onSecondary,
                onPressed:
                    () => pushPage(
                      context,
                      const ReportFormPage(kind: 'incident', openCamera: true),
                    ),
                child: const Icon(Icons.photo_camera_outlined, size: 28),
              )
              : null,
      bottomNavigationBar:
          showSidebar
              ? null
              : SafeArea(
                minimum: const EdgeInsets.fromLTRB(14, 0, 14, 10),
                child: Center(
                  heightFactor: 1,
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 640),
                    child: Material(
                      borderRadius: BorderRadius.circular(26),
                      clipBehavior: Clip.antiAlias,
                      elevation: 3,
                      color: context.agroColors.surface,
                      child: NavigationBar(
                        selectedIndex: tab,
                        onDestinationSelected: selectTab,
                        destinations: destinations,
                      ),
                    ),
                  ),
                ),
              ),
    );
  }
}

class HomeTab extends StatefulWidget {
  const HomeTab({super.key});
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

  bool expanded = true;
  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final crop = state.crop;
    if (crop == null) {
      return RefreshIndicator(
        onRefresh: state.refresh,
        child: ListView(
          padding: const EdgeInsets.all(24),
          children: [
            if (state.error != null) ...[
              ErrorPanel(state.error!, onRetry: state.refresh),
              gap,
            ],
            ClipRRect(
              borderRadius: BorderRadius.circular(24),
              child: Image.asset(
                'assets/images/hero-farm.webp',
                height: 240,
                fit: BoxFit.cover,
              ),
            ),
            const SizedBox(height: 28),
            Text(
              'Tu próximo paso\nempieza en el campo.',
              style: Theme.of(context).textTheme.headlineLarge,
            ),
            gap,
            Text(
              'Crea tu primer cultivo. Cada parcela tendrá sus propias observaciones, tareas e historial.',
              style: TextStyle(color: context.agroColors.muted, fontSize: 16),
            ),
            const SizedBox(height: 28),
            PrimaryButton(
              'Agregar mi primer cultivo',
              orange: true,
              icon: Icons.add,
              onPressed: () => pushPage(context, const CropWizardPage()),
            ),
          ],
        ),
      );
    }
    final information = asJson(state.summary['information']);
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
    final currentPlan = asJson(state.summary['latest_plan']);
    final lastReport = asList(state.summary['reports']).firstOrNull;
    final photo = crop['photo_path'];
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
        const SectionTitle('Descubre y reporta'),
        for (final category in [
          (
            'pests',
            'Plagas y enfermedades',
            'Consulta síntomas y registra lo que ves',
            Icons.pest_control_outlined,
          ),
          (
            'deficiency',
            'Deficiencias de nutrientes',
            'Reconoce señales en tus plantas',
            Icons.science_outlined,
          ),
          (
            'work',
            'Labores del cultivo',
            'Consulta guías y registra tus labores',
            Icons.agriculture_outlined,
          ),
        ]) ...[
          ActionRow(
            icon: category.$4,
            title: category.$2,
            subtitle: category.$3,
            orange: category.$1 == 'pests',
            onTap:
                () => pushPage(
                  context,
                  ParcelServicePage(
                    ParcelService.library,
                    category: category.$1,
                  ),
                ),
          ),
          smallGap,
        ],
      ],
    );
    final parcelDetails = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ParcelWeatherCard(
          key: ValueKey((crop['id'], crop['latitude'], crop['longitude'])),
          crop: crop,
        ),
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
              gap,
              OutlinedButton.icon(
                onPressed:
                    () => pushPage(
                      context,
                      currentPlan.isEmpty
                          ? const PlanFormPage()
                          : const ParcelServicePage(ParcelService.calculation),
                    ),
                icon: Icon(
                  currentPlan.isEmpty ? Icons.add : Icons.assignment_outlined,
                ),
                label: Text(
                  currentPlan.isEmpty
                      ? 'Crear mi plan de fertilización'
                      : 'Ver mi plan de fertilización',
                ),
              ),
            ],
          ),
        ),
        gap,
        ActionRow(
          icon: Icons.history,
          title: 'Historial de reportes',
          subtitle:
              lastReport == null
                  ? 'Aún no hay reportes guardados'
                  : 'Última observación · ${dateLabel(lastReport['observed_at'])}',
          onTap: () => pushPage(context, const ReportsPage()),
        ),
        if (tasks.isNotEmpty) ...[
          const SectionTitle('Próximas tareas'),
          for (final task in tasks) ...[
            ActionRow(
              icon: Icons.event_note,
              title: stringOf(task['title']),
              subtitle: dateLabel(task['due_at']),
              onTap: () => pushPage(context, TaskDetailPage(task: task)),
            ),
            smallGap,
          ],
        ],
      ],
    );
    return LayoutBuilder(
      builder: (context, constraints) {
        return RefreshIndicator(
          onRefresh: state.refresh,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 100),
            children: [
              if (expanded) ...[
                SectionTitle(
                  'Mis parcelas',
                  trailing: IconButton(
                    tooltip: 'Contraer parcelas',
                    onPressed: () => setState(() => expanded = false),
                    icon: const Icon(Icons.keyboard_arrow_up),
                  ),
                ),
                cropStrip(state),
              ] else
                CropContext(onTap: () => setState(() => expanded = true)),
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
              gap,
              if (photo is String)
                ClipRRect(
                  borderRadius: BorderRadius.circular(16),
                  child: SignedPhoto(photo, key: ValueKey(photo), height: 160),
                ),
              if (photo == null)
                ActionRow(
                  icon: Icons.add_a_photo_outlined,
                  title: 'Añade una foto de tu parcela',
                  subtitle: stringOf(crop['name']),
                  onTap: () => pushPage(context, const CropDetailsPage()),
                ),
              if (total > 0) ...[
                gap,
                Surface(
                  onTap:
                      missing.isNotEmpty
                          ? () => pushPage(context, const CropOverviewPage())
                          : null,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          const Expanded(
                            child: Text(
                              'Datos de tu parcela',
                              style: TextStyle(fontWeight: FontWeight.w700),
                            ),
                          ),
                          Text('$completed de $total completos'),
                        ],
                      ),
                      smallGap,
                      LinearProgressIndicator(
                        value: (completed / total).clamp(0.0, 1.0),
                        borderRadius: BorderRadius.circular(8),
                        semanticsLabel: 'Datos de la parcela completados',
                      ),
                    ],
                  ),
                ),
              ],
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
              gap,
              Surface(
                padding: EdgeInsets.zero,
                child: ExpansionTile(
                  leading: const Icon(Icons.tune_outlined),
                  title: const Text('Servicios de la parcela'),
                  childrenPadding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
                  children: [
                    ActionRow(
                      icon: Icons.assignment_outlined,
                      title: 'Plan de abonamiento',
                      onTap:
                          () => pushPage(
                            context,
                            const ParcelServicePage(ParcelService.calculation),
                          ),
                    ),
                    smallGap,
                    ActionRow(
                      icon: Icons.science_outlined,
                      title: 'Análisis de suelo',
                      onTap:
                          () => pushPage(
                            context,
                            const ParcelServicePage(ParcelService.soil),
                          ),
                    ),
                    smallGap,
                    ActionRow(
                      icon: Icons.chat_outlined,
                      title: 'Soporte de la parcela',
                      onTap:
                          () => pushPage(
                            context,
                            const ParcelServicePage(ParcelService.support),
                          ),
                    ),
                    smallGap,
                    ActionRow(
                      icon: Icons.build_outlined,
                      title: 'Registrar labor',
                      onTap: () => pushPage(context, const ActivityFormPage()),
                    ),
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget dailyActions(Json crop) => LayoutBuilder(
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
              title: 'Estado de mi parcela',
              image: 'field-aerial.webp',
              onTap:
                  () => pushPage(context, const ReportFormPage(kind: 'plot')),
            ),
            HomeActionCard(
              title: 'Estado de mi cultivo',
              image: cropImage(crop),
              onTap:
                  () => pushPage(context, const ReportFormPage(kind: 'crop')),
            ),
            HomeActionCard(
              title: 'Reportar incidencias',
              image: 'leaf-report.webp',
              orange: true,
              onTap:
                  () =>
                      pushPage(context, const ReportFormPage(kind: 'incident')),
            ),
            HomeActionCard(
              title: savingVisit ? 'Guardando visita…' : 'Nada relevante',
              icon: Icons.task_alt,
              onTap: () => saveVisit(crop),
            ),
          ])
            SizedBox(width: width, child: action),
        ],
      );
    },
  );

  Widget cropStrip(AppState state) => SizedBox(
    height: 136,
    child: ListView(
      scrollDirection: Axis.horizontal,
      children: [
        for (final item in state.crops)
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: InkWell(
              onTap: () => state.selectCrop(item['id'] as String),
              child: SizedBox(
                width: 76,
                child: Column(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(3),
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        border: Border.all(
                          color:
                              item['id'] == state.selectedCropId
                                  ? context.agroColors.green
                                  : Colors.transparent,
                          width: 2,
                        ),
                      ),
                      child: ClipOval(
                        child: Image.asset(
                          'assets/images/${cropImage(item)}',
                          width: 62,
                          height: 62,
                          fit: BoxFit.cover,
                        ),
                      ),
                    ),
                    smallGap,
                    Text(
                      stringOf(asJson(item['crop_type'])['name'], 'Cultivo'),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    if (item['id'] == state.selectedCropId)
                      Text(
                        stringOf(item['name']),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 11,
                          color: context.agroColors.muted,
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),
        InkWell(
          onTap: () => pushPage(context, const CropWizardPage()),
          child: SizedBox(
            width: 76,
            child: Column(
              children: [
                SizedBox(
                  width: 72,
                  height: 72,
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      border: Border.fromBorderSide(
                        BorderSide(
                          color: context.agroColors.accent,
                          width: 1.5,
                        ),
                      ),
                    ),
                    child: Icon(
                      Icons.add,
                      color: context.agroColors.accent,
                      size: 32,
                    ),
                  ),
                ),
                smallGap,
                Text('Agregar', style: TextStyle(fontSize: 12)),
              ],
            ),
          ),
        ),
      ],
    ),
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

class HomeActionCard extends StatelessWidget {
  const HomeActionCard({
    super.key,
    required this.title,
    required this.onTap,
    this.image,
    this.icon,
    this.orange = false,
  });

  final String title;
  final VoidCallback onTap;
  final String? image;
  final IconData? icon;
  final bool orange;

  @override
  Widget build(BuildContext context) {
    final colors = context.agroColors;
    final accent = orange ? colors.orange : colors.accent;
    return Surface(
      padding: const EdgeInsets.all(6),
      onTap: onTap,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(10),
            child: AspectRatio(
              aspectRatio: 4 / 3,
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
          const SizedBox(height: 6),
          Container(
            alignment: Alignment.center,
            constraints: const BoxConstraints(minHeight: 48),
            padding: const EdgeInsets.symmetric(vertical: 5, horizontal: 4),
            decoration: BoxDecoration(
              color: accent.withValues(alpha: .12),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Text(
              title,
              textAlign: TextAlign.center,
              style: Theme.of(
                context,
              ).textTheme.labelLarge?.copyWith(color: colors.text),
            ),
          ),
        ],
      ),
    );
  }
}

class ParcelWeatherCard extends StatefulWidget {
  const ParcelWeatherCard({super.key, required this.crop});
  final Json crop;

  @override
  State<ParcelWeatherCard> createState() => _ParcelWeatherCardState();
}

class _ParcelWeatherCardState extends State<ParcelWeatherCard> {
  Future<dynamic>? weather;
  Timer? updates;

  String get path {
    final crop = widget.crop;
    return '/crops/${crop['id']}/weather?location=${crop['latitude']},${crop['longitude']}';
  }

  @override
  void initState() {
    super.initState();
    if (widget.crop['latitude'] != null && widget.crop['longitude'] != null) {
      weather = load();
      updates = Timer.periodic(const Duration(minutes: 2), (_) {
        if (mounted && TickerMode.valuesOf(context).enabled) refreshReading();
      });
    }
  }

  Future<dynamic> load() => context.read<AppState>().downloaded(path);

  void refreshReading() => setState(() => weather = load());

  @override
  void dispose() {
    updates?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Surface(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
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
        gap,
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
              final readTime = fetched == null
                  ? null
                  : TimeOfDay.fromDateTime(fetched.toLocal()).format(context);
              if (current['temperature_2m'] is! num ||
                  (age != null && age >= const Duration(hours: 24))) {
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'El clima aparecerá cuando se reciba una lectura de la parcela.',
                    ),
                    if (snapshot.connectionState != ConnectionState.waiting)
                      TextButton(
                        onPressed: refreshReading,
                        child: const Text('Actualizar clima'),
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
                      for (final metric in [
                        ('Lluvia', 'precipitation', 'mm'),
                        ('Viento', 'wind_speed_10m', 'km/h'),
                        ('Humedad', 'relative_humidity_2m', '%'),
                      ])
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
                  if (stale &&
                      snapshot.connectionState != ConnectionState.waiting)
                    TextButton(
                      onPressed: refreshReading,
                      child: const Text('Actualizar clima'),
                    ),
                ],
              );
            },
          ),
      ],
    ),
  );
}
