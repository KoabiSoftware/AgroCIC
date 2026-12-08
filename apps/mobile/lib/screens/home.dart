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
  int tab = 0;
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
    return Scaffold(
      appBar: AppBar(
        title: const Text(
          'AgroCIC',
          style: TextStyle(fontWeight: FontWeight.w800),
        ),
        actions: [
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: TextButton.icon(
              onPressed: () => setState(() => tab = 2),
              icon: Icon(
                Icons.eco_outlined,
                size: 18,
                color: context.agroColors.orange,
              ),
              label: Text(
                '${state.progress['points'] ?? 0} pts',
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
            tooltip: 'Notificaciones',
            onPressed: () => pushPage(context, const NotificationsPage()),
            icon: const Icon(Icons.notifications_none),
          ),
          const SizedBox(width: 6),
        ],
      ),
      body: SafeArea(
        bottom: false,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 640),
            child: switch (tab) {
              1 => const WorkTab(),
              2 => const ProgressTab(),
              3 => const ProfileTab(),
              _ => const HomeTab(),
            },
          ),
        ),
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
      bottomNavigationBar: SafeArea(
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
                onDestinationSelected: (index) => setState(() => tab = index),
                destinations: const [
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
                ],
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
    return RefreshIndicator(
      onRefresh: state.refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(18, 8, 18, 100),
        children: [
          Text(
            'Tu campo, al día',
            style: Theme.of(context).textTheme.headlineMedium,
          ),
          smallGap,
          if (expanded) ...[
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Mis parcelas',
                    style: Theme.of(context).textTheme.titleLarge,
                  ),
                ),
                IconButton(
                  tooltip: 'Contraer parcelas',
                  onPressed: () => setState(() => expanded = false),
                  icon: Icon(
                    Icons.keyboard_arrow_up,
                    color: context.agroColors.accent,
                  ),
                ),
              ],
            ),
            smallGap,
            cropStrip(state),
          ] else
            CropContext(onTap: () => setState(() => expanded = true)),
          if (state.error != null) ...[
            gap,
            ErrorPanel(state.error!, onRetry: state.refresh),
          ],
          if (state.error == null && !state.loading)
            Text(
              state.queue.busy
                  ? 'Sincronizando…'
                  : state.lastServerSync == null
                  ? 'Conexión por comprobar'
                  : 'Última actualización: ${dateLabel(state.lastServerSync!.toIso8601String())}',
              style: TextStyle(color: context.agroColors.muted),
            ),
          if (state.queue.count > 0) ...[
            gap,
            ActionRow(
              icon: Icons.cloud_upload_outlined,
              title: '${state.queue.count} registro(s) pendiente(s)',
              subtitle: 'Guardados en este dispositivo',
              orange: true,
              onTap: () => pushPage(context, const SyncPage()),
            ),
          ],
          const SizedBox(height: 18),
          if (crop['photo_path'] == null) ...[
            ClipRRect(
              borderRadius: BorderRadius.circular(18),
              child: Image.asset(
                'assets/images/field-aerial.webp',
                height: 150,
                width: double.infinity,
                fit: BoxFit.cover,
                semanticLabel: 'Paisaje agrícola ilustrativo',
              ),
            ),
            smallGap,
          ],
          if (crop['photo_path'] is String)
            SignedPhoto(
              crop['photo_path'] as String,
              key: ValueKey(crop['photo_path']),
              height: 150,
            ),
          smallGap,
          PrimaryButton(
            'Registrar observación',
            icon: Icons.photo_camera_outlined,
            onPressed:
                () => pushPage(
                  context,
                  const ReportFormPage(kind: 'incident', openCamera: true),
                ),
          ),
          smallGap,
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              TextButton.icon(
                icon: const Icon(Icons.build_outlined),
                label: const Text('Registrar labor'),
                onPressed: () => pushPage(context, const ActivityFormPage()),
              ),
              TextButton.icon(
                icon: const Icon(Icons.calendar_today_outlined),
                label: const Text('Ver mi plan'),
                onPressed:
                    () => pushPage(
                      context,
                      const ParcelServicePage(ParcelService.calculation),
                    ),
              ),
            ],
          ),
          smallGap,
          if (crop['photo_path'] == null)
            ActionRow(
              icon: Icons.add_a_photo_outlined,
              title: 'Tu parcela, con tu foto',
              subtitle: 'Personaliza ${crop['name']}.',
              onTap: () => pushPage(context, const CropDetailsPage()),
            ),

          const SizedBox(height: 18),
          LimePanel(
            onTap: () => pushPage(context, const CropOverviewPage()),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Información del cultivo',
                  style: Theme.of(context).textTheme.titleLarge?.copyWith(
                    color: context.agroColors.text,
                  ),
                ),
                smallGap,
                Text(
                  total > 0
                      ? '$completed de $total datos registrados'
                      : 'Añade los datos que conoces de tu parcela.',
                  style: TextStyle(color: context.agroColors.text),
                ),
                if (missing.isNotEmpty) ...[
                  const SizedBox(height: 6),
                  Text(
                    'Completa la ficha para dar más contexto.',
                    style: TextStyle(
                      color: context.agroColors.text,
                      fontSize: 13,
                    ),
                  ),
                ],
                gap,
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        missing.isEmpty && total > 0
                            ? 'Ver mi ficha'
                            : 'Completar ficha',
                        style: TextStyle(
                          color: context.agroColors.text,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Icon(Icons.arrow_forward, color: context.agroColors.text),
                  ],
                ),
              ],
            ),
          ),
          const SectionTitle('Plan de abonamiento'),
          const Text('Pendiente de configuración agronómica'),
          ActionRow(
            icon: Icons.assignment_outlined,
            title: 'Consultar plan',
            onTap:
                () => pushPage(
                  context,
                  const ParcelServicePage(ParcelService.calculation),
                ),
          ),
          ActionRow(
            icon: Icons.science_outlined,
            title: 'Análisis de suelo',
            onTap:
                () => pushPage(
                  context,
                  const ParcelServicePage(ParcelService.soil),
                ),
          ),
          ActionRow(
            icon: Icons.menu_book_outlined,
            title: 'Biblioteca técnica',
            onTap:
                () => pushPage(
                  context,
                  const ParcelServicePage(ParcelService.library),
                ),
          ),
          ActionRow(
            icon: Icons.chat_outlined,
            title: 'Soporte de la parcela',
            onTap:
                () => pushPage(
                  context,
                  const ParcelServicePage(ParcelService.support),
                ),
          ),
          const SectionTitle('¿Cómo está tu parcela hoy?'),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: HomeActionCard(
                  title: 'Estado de mi parcela',
                  image: 'field-aerial.webp',
                  onTap:
                      () =>
                          pushPage(context, const ReportFormPage(kind: 'plot')),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: HomeActionCard(
                  title: 'Estado de mi cultivo',
                  image: cropImage(crop),
                  onTap:
                      () =>
                          pushPage(context, const ReportFormPage(kind: 'crop')),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: HomeActionCard(
                  title: 'Reportar incidencias',
                  subtitle: 'Foto y observación',
                  icon: Icons.warning_amber_outlined,
                  orange: true,
                  onTap:
                      () => pushPage(
                        context,
                        const ReportFormPage(kind: 'incident'),
                      ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: HomeActionCard(
                  title: 'Nada relevante',
                  subtitle:
                      savingVisit ? 'Guardando visita…' : 'Registrar mi visita',
                  icon: Icons.task_alt,
                  onTap: () => saveVisit(crop),
                ),
              ),
            ],
          ),
          const SectionTitle('Descubre y reporta'),
          ActionRow(
            icon: Icons.pest_control_outlined,
            title: 'Plagas y enfermedades',
            subtitle: 'Consulta síntomas y registra lo que observes',
            orange: true,
            onTap:
                () => pushPage(
                  context,
                  const ParcelServicePage(
                    ParcelService.library,
                    category: 'pests',
                  ),
                ),
          ),
          gap,
          ActionRow(
            icon: Icons.eco_outlined,
            title: 'Deficiencias de nutrientes',
            subtitle: 'Reconoce posibles señales en tus plantas',
            onTap:
                () => pushPage(
                  context,
                  const ParcelServicePage(
                    ParcelService.library,
                    category: 'deficiency',
                  ),
                ),
          ),
          gap,
          ActionRow(
            icon: Icons.agriculture_outlined,
            title: 'Labores del cultivo',
            subtitle: 'Consulta las guías y registra lo que realizaste',
            onTap:
                () => pushPage(
                  context,
                  const ParcelServicePage(
                    ParcelService.library,
                    category: 'work',
                  ),
                ),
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
              gap,
            ],
          ],
          const SectionTitle('Ficha del cultivo'),
          Surface(
            child: Column(
              children: [
                dataRow('Cultivo', stringOf(asJson(crop['crop_type'])['name'])),
                dataRow('Parcela', stringOf(crop['name'])),
                dataRow(
                  'Ubicación',
                  stringOf(crop['location_label'], 'Por completar'),
                ),
                dataRow('Etapa', stageLabels[crop['stage']] ?? 'Por confirmar'),
                dataRow(
                  'Superficie',
                  crop['area_ha'] == null
                      ? 'Por completar'
                      : '${crop['area_ha']} ha',
                ),
                gap,
                OutlinedButton.icon(
                  onPressed: () => pushPage(context, const CropDetailsPage()),
                  icon: const Icon(Icons.edit_outlined),
                  label: const Text('Editar ficha'),
                ),
              ],
            ),
          ),
          gap,
          ActionRow(
            icon: Icons.cloud_outlined,
            title: 'Clima de tu parcela',
            subtitle: 'Condiciones de la ubicación registrada',
            onTap: () => pushPage(context, const WeatherPage()),
          ),
          gap,
          ActionRow(
            icon: Icons.history,
            title: 'Historial de reportes',
            subtitle: 'Observaciones y revisiones de este cultivo',
            onTap: () => pushPage(context, const ReportsPage()),
          ),
        ],
      ),
    );
  }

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

  Widget dataRow(String label, String value) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 7),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          width: 105,
          child: Text(label, style: TextStyle(color: context.agroColors.muted)),
        ),
        Expanded(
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
    this.subtitle,
    this.orange = false,
  });
  final String title;
  final VoidCallback onTap;
  final String? image;
  final String? subtitle;
  final IconData? icon;
  final bool orange;
  @override
  Widget build(BuildContext context) => Surface(
    padding: EdgeInsets.zero,
    color:
        image == null
            ? (orange ? context.agroColors.orange : context.agroColors.accent)
                .withValues(alpha: .08)
            : null,
    onTap: onTap,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (image != null)
          Image.asset(
            'assets/images/$image',
            height: 105,
            width: double.infinity,
            fit: BoxFit.cover,
          )
        else
          Padding(
            padding: const EdgeInsets.fromLTRB(15, 17, 15, 0),
            child: Icon(
              icon,
              color:
                  orange
                      ? context.agroColors.orange
                      : context.agroColors.accent,
              size: 38,
            ),
          ),
        Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (image == null) ...[
                Text(
                  title,
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 5),
              ],
              Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  Expanded(
                    child: Text(
                      image == null ? subtitle ?? '' : title,
                      style: TextStyle(
                        color:
                            image == null
                                ? context.agroColors.muted
                                : context.agroColors.text,
                        fontSize: image == null ? 12 : 16,
                        fontWeight:
                            image == null ? FontWeight.w400 : FontWeight.w700,
                      ),
                    ),
                  ),
                  const SizedBox(width: 6),
                  Icon(
                    Icons.arrow_forward,
                    color: context.agroColors.orange,
                    size: 20,
                  ),
                ],
              ),
            ],
          ),
        ),
      ],
    ),
  );
}

class WeatherPage extends StatelessWidget {
  const WeatherPage({super.key});
  @override
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    final crop = state.crop!;
    if (crop['latitude'] == null || crop['longitude'] == null) {
      return AgroPage(
        title: 'El clima de tu parcela',
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            EmptyState(
              title: 'Añade una ubicación',
              message:
                  'Necesitamos un punto aproximado para consultar las condiciones del entorno.',
              icon: Icons.location_on_outlined,
              action: PrimaryButton(
                'Completar ubicación',
                onPressed: () => pushPage(context, const CropDetailsPage()),
              ),
            ),
          ],
        ),
      );
    }
    return AgroPage(
      title: 'El clima de tu parcela',
      child: RemoteBody(
        load: () => state.api.get('/crops/${crop['id']}/weather'),
        builder: (data, reload) {
          final weather = asJson(data);
          final current = asJson(weather['current']);
          final units = asJson(weather['current_units']);
          return ListView(
            padding: const EdgeInsets.all(20),
            children: [
              const CropContext(),
              const SizedBox(height: 24),
              Surface(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      Icons.cloud_outlined,
                      color: context.agroColors.accent,
                      size: 52,
                    ),
                    gap,
                    Text(
                      current['temperature_2m'] == null
                          ? 'Datos actuales no disponibles'
                          : '${current['temperature_2m']} ${units['temperature_2m'] ?? '°C'}',
                      style: Theme.of(context).textTheme.headlineLarge,
                    ),
                    smallGap,
                    Text(
                      'Actualizado: ${current['time'] ?? weather['fetched_at'] ?? 'Sin fecha'}',
                      style: TextStyle(color: context.agroColors.muted),
                    ),
                    gap,
                    if (current['relative_humidity_2m'] != null)
                      Text('Humedad: ${current['relative_humidity_2m']} %'),
                    if (current['precipitation'] != null)
                      Text(
                        'Precipitación: ${current['precipitation']} ${units['precipitation'] ?? 'mm'}',
                      ),
                    if (current['wind_speed_10m'] != null)
                      Text(
                        'Viento: ${current['wind_speed_10m']} ${units['wind_speed_10m'] ?? 'km/h'}',
                      ),
                  ],
                ),
              ),
              gap,
              Text(
                'Fuente: Open-Meteo. Las condiciones corresponden a la ubicación aproximada y pueden diferir de lo que observas en tu parcela. No modifican automáticamente tus dosis.',
                style: TextStyle(color: context.agroColors.muted),
              ),
            ],
          );
        },
      ),
    );
  }
}
