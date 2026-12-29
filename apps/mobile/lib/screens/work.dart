import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:uuid/uuid.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/offline_guidance.dart';
import '../core/theme.dart';
import '../core/task_reminders.dart';
import '../widgets/parcel_banner.dart';
import '../widgets/ui.dart';
import '../widgets/realtime_body.dart';
import 'soil_upload.dart';
import 'crops.dart' show FirstParcel;
import 'reports.dart' show ReportsPage;

class RegionalRecommendation extends StatelessWidget {
  const RegionalRecommendation({super.key, required this.calculation});
  final Json calculation;

  List<Widget> amounts(dynamic result) => [
    for (final output in asJson(result).entries)
      ListTile(
        contentPadding: EdgeInsets.zero,
        title: Text(output.key.replaceAll('_', ' ')),
        subtitle: Text(
          '${asJson(output.value)['value']} ${asJson(output.value)['unit']}',
        ),
      ),
  ];

  @override
  Widget build(BuildContext context) {
    final source = asJson(calculation['source']);
    final saved = asJson(calculation['saved_plan']);
    final previous = asList(
      calculation['runs'],
    ).where((run) => run['status'] == 'calculated' && run['id'] != saved['id']);
    return Surface(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const SectionTitle('Recomendación para tu parcela'),
          Text(
            stringOf(
              calculation['farmer_message'],
              'Consulta la configuración de tu plan.',
            ),
          ),
          if (calculation['workbook'] != null)
            CoffeeSchedule(program: asJson(calculation['workbook'])),
          if (source.isNotEmpty && saved.isEmpty)
            Text(stringOf(source['message'])),
          if (saved.isNotEmpty && source.isNotEmpty) ...[
            smallGap,
            Text('Referencia de suelo de ${source['locality']}'),
            if (source['sampled_on'] != null)
              Text('Muestreo del ${dateLabel(source['sampled_on'])}'),
            if (source['type'] == 'weak_reference')
              Text(stringOf(source['message'])),
            ...amounts(calculation['result']),
          ],
          if (previous.isNotEmpty)
            ExpansionTile(
              tilePadding: EdgeInsets.zero,
              title: const Text('Recomendaciones anteriores'),
              children: [
                for (final run in previous)
                  ExpansionTile(
                    title: Text(dateLabel(run['created_at'])),
                    children: amounts(run['result']),
                  ),
              ],
            ),
        ],
      ),
    );
  }
}

class _VerifiedAltitudeInput extends StatefulWidget {
  const _VerifiedAltitudeInput({required this.cropId, required this.reload});
  final String cropId;
  final VoidCallback reload;
  @override
  State<_VerifiedAltitudeInput> createState() => _VerifiedAltitudeInputState();
}

class _VerifiedAltitudeInputState extends State<_VerifiedAltitudeInput> {
  final field = TextEditingController();
  bool busy = false;
  @override
  void dispose() {
    field.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    final value = double.tryParse(field.text.trim().replaceAll(',', '.'));
    if (value == null || !value.isFinite || value < -500 || value > 9000) {
      showMessage(context, 'Ingresa una altitud verificada válida.');
      return;
    }
    setState(() => busy = true);
    try {
      await context.read<AppState>().api.post(
        '/soil-workspace/parcels/${widget.cropId}/altitude',
        {'altitude_m': value},
      );
      if (mounted) {
        showMessage(context, 'Altitud guardada.');
        widget.reload();
      }
    } catch (e) {
      if (mounted) showMessage(context, errorMessage(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Surface(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Text(
          'Completar altitud para calcular',
          style: TextStyle(fontWeight: FontWeight.bold),
        ),
        const Text(
          'Registra únicamente la altitud verificada de tu parcela, en metros sobre el nivel del mar.',
        ),
        formField(
          'Altitud de la parcela (m s. n. m.)',
          field,
          keyboardType: const TextInputType.numberWithOptions(
            decimal: true,
            signed: true,
          ),
        ),
        PrimaryButton('Guardar altitud', busy: busy, onPressed: submit),
      ],
    ),
  );
}

class ParcelGuidance extends StatelessWidget {
  const ParcelGuidance({
    super.key,
    required this.cropId,
    required this.guidance,
    required this.results,
    required this.reload,
  });
  final String cropId;
  final Json guidance;
  final List<Json> results;
  final VoidCallback reload;

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final local =
        state.queue.items
            .where(
              (r) =>
                  r['crop_id'] == cropId &&
                  r['path'] == '/crops/$cropId/reports' &&
                  r['report_saved'] != true,
            )
            .map((r) => asJson(r['body']))
            .toList();
    final completed =
        results
            .where(
              (t) =>
                  t['status'] == 'completed' &&
                  t['followup'] == null &&
                  !state.queue.items.any(
                    (r) => r['path'] == '/tasks/${t['id']}/followup',
                  ),
            )
            .toList()
          ..sort(
            (a, b) => stringOf(b['due_at']).compareTo(stringOf(a['due_at'])),
          );
    final last = completed.firstOrNull;
    final soil = asJson(guidance['soil']);
    if (guidance.isEmpty && local.isEmpty && last == null) {
      return const SizedBox.shrink();
    }
    final attention = local.isNotEmpty || guidance['priority'] == true;
    final colors = context.agroColors;
    return Surface(
      color: attention ? colors.softOrange : colors.softGreen,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                local.isNotEmpty
                    ? Icons.cloud_off_outlined
                    : Icons.tips_and_updates_outlined,
                size: 20,
                color: attention ? colors.orange : colors.accent,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  local.isNotEmpty
                      ? 'Por sincronizar'
                      : attention
                      ? 'Revisa esto primero'
                      : 'Seguimiento de tu parcela',
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
          smallGap,
          if (local.isNotEmpty) ...[
            const Text(
              'Tienes reportes en este dispositivo. Sincroniza para actualizar tu agenda.',
            ),
            for (final r in localSuggestions(
              guidance,
              local,
              DateTime.now().toUtc(),
            ))
              ExpansionTile(
                title: Text('${r['title']} · orientación local'),
                children: [
                  for (final step in r['steps'] as List)
                    ListTile(title: Text(step.toString())),
                ],
              ),
          ] else if (guidance.isNotEmpty) ...[
            Text(
              stringOf(guidance['note']),
              style: const TextStyle(height: 1.35),
            ),
            smallGap,
            Text(
              [
                if (guidance['reports'] != null)
                  "Reportes en 7 días · ${guidance['reports']}",
                const {'gemini', 'openai'}.contains(guidance['source'])
                    ? 'IA y reglas'
                    : 'Reglas de seguimiento',
              ].join('   ·   '),
              style: TextStyle(color: colors.muted, fontSize: 12),
            ),
            if (soil.isNotEmpty)
              Text(
                "Referencia de la zona · pH ${soil['ph'] ?? '—'} · CIC ${soil['cec'] ?? '—'} meq/100 g",
                style: TextStyle(color: colors.muted, fontSize: 12),
              ),
          ],
          if (last != null) ...[
            smallGap,
            Text('¿Cómo evolucionó el cultivo después de «${last['title']}»?'),
            Wrap(
              children: [
                for (final item
                    in const {
                      'better': 'Mejoró',
                      'same': 'Sigue igual',
                      'worse': 'Empeoró',
                    }.entries)
                  TextButton(
                    onPressed:
                        state.queue.busy
                            ? null
                            : () async {
                              try {
                                final saved = await state.queue.save(
                                  path: '/tasks/${last['id']}/followup',
                                  cropId: cropId,
                                  body: {
                                    'id': const Uuid().v4(),
                                    'outcome': item.key,
                                  },
                                );
                                if (!context.mounted) return;
                                showMessage(
                                  context,
                                  saved.queued
                                      ? 'Seguimiento pendiente de sincronizar.'
                                      : item.key == 'better'
                                      ? 'Evolución registrada.'
                                      : 'Enviado a revisión agronómica.',
                                );
                                reload();
                              } catch (e) {
                                if (context.mounted) {
                                  showMessage(context, errorMessage(e));
                                }
                              }
                            },
                    child: Text(item.value),
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

String _taskBlockLabel(String reason) {
  final day =
      RegExp(
        r'^Disponible desde el (\d{4}-\d{2}-\d{2})$',
      ).firstMatch(reason)?[1];
  return day == null ? reason : 'Disponible desde el ${dateLabel(day)}';
}

class WorkTab extends StatefulWidget {
  const WorkTab({super.key, this.refreshRevision = 0});
  final int refreshRevision;
  @override
  State<WorkTab> createState() => _WorkTabState();
}

class _WorkTabState extends State<WorkTab> {
  String? editingCrop;
  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final compact = MediaQuery.sizeOf(context).width < 640;
    final cropId = state.selectedCropId;
    if (cropId == null) {
      return ListView(
        padding: fieldTabPadding(context),
        children: [
          if (state.error != null)
            ErrorPanel(state.error!, onRetry: state.refresh),
          const FirstParcel(apply: true),
        ],
      );
    }
    final agendaPath = '/crops/$cropId/agenda';
    final plansPath = '/crops/$cropId/plans';
    final savedAgenda = state.cachedDownload(agendaPath);
    final savedPlans = state.cachedDownload(plansPath);
    final crop = state.crop;
    final cropHasPreview = crop?.containsKey('latest_plan') == true;
    final preview =
        cropHasPreview ? (crop?['latest_plan']) : state.summary['latest_plan'];
    final hasPreview =
        cropHasPreview || state.summary.containsKey('latest_plan');
    final history = asList(
      savedPlans,
    ).where((plan) => plan['id'] != asJson(preview)['id']);
    final previewPlans =
        hasPreview
            ? [
              if (preview != null) ...[preview, ...history],
            ]
            : savedPlans;
    return RemoteBody(
      key: ValueKey(cropId),
      keepData: true,
      revision: state.recordsRevision + widget.refreshRevision,
      initialData: previewPlans,
      loadingView: ListView(
        padding: fieldTabPadding(context),
        children: [
          if (state.crop case final parcel?)
            ParcelBanner(
              crop: parcel,
              parcels: state.crops,
              onSelect: state.selectCrop,
              compact: compact,
            ),
          gap,
          const Text('Cargando el plan de tu parcela…'),
        ],
      ),
      load: () async {
        try {
          return await state.downloaded(plansPath);
        } catch (_) {
          if (previewPlans != null) return previewPlans;
          rethrow;
        }
      },
      builder:
          (planData, reloadPlans) => RealtimeBody(
            table: 'soil_workspace_revision',
            accountScoped: true,
            revision: state.recordsRevision + widget.refreshRevision,
            initialData: savedAgenda,
            loadingView: const Center(child: CircularProgressIndicator()),
            load: () async {
              try {
                final agenda = await state.downloaded(agendaPath);
                if (!state.refreshingAll) state.refreshTaskReminders();
                return agenda;
              } catch (error) {
                return {
                  ...asJson(savedAgenda),
                  'load_error': errorMessage(error),
                };
              }
            },
            builder: (data, reloadAgenda) {
              void reload() {
                reloadPlans();
                reloadAgenda();
              }

              final agenda = asJson(data);
              final calculation = asJson(agenda['calculation']);
              final tasks =
                  asList(agenda['tasks'])
                      .where(
                        (task) =>
                            !state.queue.items.any(
                              (item) =>
                                  asJson(item['body'])['task_id'] == task['id'],
                            ),
                      )
                      .toList();
              final plans =
                  asList(planData).toList()..sort(
                    (a, b) => stringOf(
                      b['updated_at'],
                    ).compareTo(stringOf(a['updated_at'])),
                  );
              final currentPlan = plans.firstOrNull;
              final results =
                  tasks
                      .where(
                        (task) =>
                            task['status'] == 'completed' ||
                            task['status'] == 'skipped',
                      )
                      .toList();

              final canEdit = [
                'draft',
                'changes_requested',
              ].contains(currentPlan?['status']);
              void editPlan() {
                setState(() => editingCrop = cropId);
              }

              final pending =
                  tasks
                      .where(
                        (task) =>
                            task['status'] == 'pending' ||
                            task['status'] == 'partial',
                      )
                      .toList()
                    ..sort(
                      (a, b) => stringOf(
                        a['due_at'],
                        '9999',
                      ).compareTo(stringOf(b['due_at'], '9999')),
                    );
              final guidance = asJson(agenda['guidance']);
              final ready = pending.where(
                (task) => task['blocked_reason'] == null,
              );
              final next =
                  ready
                      .where((task) => task['id'] == guidance['task_id'])
                      .firstOrNull ??
                  ready.firstOrNull;
              final remaining = pending.where((task) => task != next);
              final completed =
                  results.where((task) => task['status'] == 'completed').length;
              final colors = context.agroColors;
              Future<void> openTask(Json task) async {
                await pushPage(context, TaskDetailPage(task: task));
                if (context.mounted) reload();
              }

              Future<void> consult() async {
                await pushPage(context, const ReportsPage(forReview: true));
                if (context.mounted) reload();
              }

              return Column(
                children: [
                  ListTile(
                    leading: Image.asset(
                      'assets/images/gallito.webp',
                      width: 48,
                      height: 48,
                    ),
                    title: const Text('Asistente de campo'),
                    subtitle: Text(stringOf(crop?['name'], 'Mi parcela')),
                  ),
                  Expanded(
                    child: Stack(
                      children: [
                        Positioned.fill(
                          child: ColoredBox(color: colors.softGreen),
                        ),
                        Positioned.fill(
                          child: CustomPaint(
                            painter: _FieldWallpaper(
                              colors.accent.withValues(alpha: .14),
                            ),
                          ),
                        ),
                        if (editingCrop == cropId)
                          Positioned.fill(
                            child: PlanFormPage(
                              key: ValueKey(cropId),
                              plan: canEdit ? currentPlan : null,
                              template: canEdit ? null : currentPlan,
                              inline: true,
                              onSaved: () {
                                setState(() => editingCrop = null);
                                reload();
                              },
                              onClose: () => setState(() => editingCrop = null),
                            ),
                          )
                        else
                          ListView(
                            padding: const EdgeInsets.all(16),
                            children: [
                              _chatBubble(
                                context,
                                Text(
                                  '¡Hola! ¿Qué te gustaría hacer hoy en ${stringOf(crop?['name'], 'tu parcela')}?',
                                ),
                              ),
                              if (agenda['load_error']
                                  case final String message)
                                ErrorPanel(message, onRetry: reloadAgenda),
                              if (calculation.isNotEmpty)
                                RegionalRecommendation(
                                  calculation: calculation,
                                ),
                              if (asList(calculation['diagnostics']).any(
                                (issue) =>
                                    issue['code'] ==
                                    'reference_altitude_pending',
                              ))
                                _VerifiedAltitudeInput(
                                  cropId: cropId,
                                  reload: reload,
                                ),
                              _chatBubble(
                                context,
                                Column(
                                  crossAxisAlignment:
                                      CrossAxisAlignment.stretch,
                                  children: [
                                    Text(
                                      currentPlan == null
                                          ? 'Preparemos tu plan de fertilización.'
                                          : 'Tu configuración está guardada.',
                                    ),
                                    FilledButton(
                                      onPressed: editPlan,
                                      child: Text(
                                        currentPlan == null
                                            ? 'Crear mi plan'
                                            : 'Personalizar mi plan',
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              if (next != null)
                                ActionRow(
                                  icon: Icons.event_available_outlined,
                                  title: stringOf(next['title']),
                                  subtitle:
                                      next['status'] == 'partial'
                                          ? 'Continúa esta tarea'
                                          : 'Tu siguiente tarea',
                                  onTap: () => openTask(next),
                                ),
                              if (next != null)
                                TextButton(
                                  onPressed: () => openTask(next),
                                  child: const Text("Ver instrucciones"),
                                ),
                              for (final task in remaining)
                                ActionRow(
                                  icon: Icons.event_note,
                                  title: stringOf(task['title']),
                                  subtitle:
                                      task['blocked_reason'] != null
                                          ? _taskBlockLabel(
                                            stringOf(task['blocked_reason']),
                                          )
                                          : dateLabel(task['due_at']),
                                  onTap: () => openTask(task),
                                ),
                              if ((agenda['review_count'] as num? ?? 0) > 0)
                                _chatBubble(
                                  context,
                                  const Text(
                                    'Hay tareas que requieren revisión individual del agrónomo.',
                                  ),
                                ),
                              ParcelGuidance(
                                cropId: cropId,
                                guidance: guidance,
                                results: results,
                                reload: reload,
                              ),
                              if (results.isNotEmpty)
                                ExpansionTile(
                                  title: Text(
                                    'Resultados de tareas ($completed)',
                                  ),
                                  children: [
                                    for (final task in results)
                                      ListTile(
                                        title: Text(stringOf(task['title'])),
                                        subtitle: Text(
                                          dateLabel(task['due_at']),
                                        ),
                                      ),
                                  ],
                                ),
                            ],
                          ),
                      ],
                    ),
                  ),
                  Align(
                    alignment: Alignment.centerRight,
                    child: Padding(
                      padding: const EdgeInsets.all(8),
                      child: FilledButton.icon(
                        icon: const Icon(Icons.menu_open),
                        label: const Text('Abrir opciones'),
                        onPressed:
                            () => showModalBottomSheet<void>(
                              context: context,
                              showDragHandle: true,
                              isScrollControlled: true,
                              builder:
                                  (sheet) => SafeArea(
                                    child: SingleChildScrollView(
                                      child: Column(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          const ListTile(
                                            title: Text('Asistente de campo'),
                                          ),
                                          ListTile(
                                            title: const Text(
                                              'Crear o personalizar mi plan',
                                            ),
                                            onTap: () {
                                              Navigator.pop(sheet);
                                              editPlan();
                                            },
                                          ),
                                          if (currentPlan?['id'] != null)
                                            ListTile(
                                              title: const Text(
                                                'Ver datos de mi plan',
                                              ),
                                              onTap: () async {
                                                Navigator.pop(sheet);
                                                await pushPage(
                                                  context,
                                                  PlanDetailPage(
                                                    id: stringOf(
                                                      currentPlan?['id'],
                                                    ),
                                                    cropId: cropId,
                                                  ),
                                                );
                                                if (context.mounted) reload();
                                              },
                                            ),
                                          ListTile(
                                            title: const Text(
                                              'Subir análisis de suelo',
                                            ),
                                            onTap: () async {
                                              Navigator.pop(sheet);
                                              await pushPage(
                                                context,
                                                SoilUpload(cropId: cropId),
                                              );
                                              if (context.mounted) reload();
                                            },
                                          ),
                                          ListTile(
                                            title: const Text(
                                              'Consultar al agrónomo',
                                            ),
                                            onTap: () {
                                              Navigator.pop(sheet);
                                              consult();
                                            },
                                          ),
                                          if (state.crop case final parcel?)
                                            ParcelBanner(
                                              crop: parcel,
                                              parcels: state.crops,
                                              onSelect: (id) {
                                                Navigator.pop(sheet);
                                                state.selectCrop(id);
                                              },
                                              compact: compact,
                                            ),
                                          if (plans.length > 1)
                                            ExpansionTile(
                                              title: const Text(
                                                'Planes anteriores',
                                              ),
                                              children: [
                                                for (final plan in plans.skip(
                                                  1,
                                                ))
                                                  ListTile(
                                                    title: Text(
                                                      dateLabel(
                                                        plan['created_at'],
                                                      ),
                                                    ),
                                                    onTap: () {
                                                      Navigator.pop(sheet);
                                                      pushPage(
                                                        context,
                                                        PlanDetailPage(
                                                          id: stringOf(
                                                            plan['id'],
                                                          ),
                                                          cropId: cropId,
                                                        ),
                                                      );
                                                    },
                                                  ),
                                              ],
                                            ),
                                        ],
                                      ),
                                    ),
                                  ),
                            ),
                      ),
                    ),
                  ),
                ],
              );
            },
          ),
    );
  }
}

class _FieldWallpaper extends CustomPainter {
  const _FieldWallpaper(this.color);
  final Color color;
  @override
  void paint(Canvas canvas, Size size) {
    final pen =
        Paint()
          ..color = color
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.3;
    for (double y = 20; y < size.height + 40; y += 80) {
      for (double x = 18; x < size.width + 40; x += 78) {
        canvas.save();
        canvas.translate(x + ((y ~/ 80).isOdd ? 28 : 0), y);
        canvas.rotate(-.5);
        canvas.drawOval(
          Rect.fromCenter(center: Offset.zero, width: 13, height: 27),
          pen,
        );
        canvas.drawLine(const Offset(0, -12), const Offset(0, 16), pen);
        canvas.drawOval(
          Rect.fromCenter(center: const Offset(35, 30), width: 9, height: 15),
          pen,
        );
        canvas.drawOval(
          Rect.fromCenter(center: const Offset(30, 24), width: 10, height: 7),
          pen,
        );
        canvas.drawOval(
          Rect.fromCenter(center: const Offset(40, 24), width: 10, height: 7),
          pen,
        );
        canvas.restore();
      }
    }
  }

  @override
  bool shouldRepaint(covariant _FieldWallpaper oldDelegate) =>
      oldDelegate.color != color;
}

Widget _chatBubble(
  BuildContext context,
  Widget child, {
  bool farmer = false,
}) => Align(
  alignment: farmer ? Alignment.centerRight : Alignment.centerLeft,
  child: Container(
    constraints: const BoxConstraints(maxWidth: 560),
    margin: const EdgeInsets.only(bottom: 12),
    padding: const EdgeInsets.all(13),
    decoration: BoxDecoration(
      color: farmer ? context.agroColors.softGreen : context.agroColors.surface,
      border: Border.all(color: context.agroColors.border),
      borderRadius: BorderRadius.circular(14),
    ),
    child: child,
  ),
);

class TaskReminderSettingsPage extends StatefulWidget {
  const TaskReminderSettingsPage({super.key});
  @override
  State<TaskReminderSettingsPage> createState() =>
      _TaskReminderSettingsPageState();
}

class _TaskReminderSettingsPageState extends State<TaskReminderSettingsPage> {
  final form = GlobalKey<FormState>();
  late final AppState app;
  late final String key;
  late final TextEditingController hours;
  late final TextEditingController total;
  late bool enabled;
  bool saving = false;
  String? error;

  @override
  void initState() {
    super.initState();
    app = context.read<AppState>();
    key = 'agrocic.reminders.${app.userId}';
    enabled = app.prefs.getBool('$key.enabled') ?? false;
    hours = TextEditingController(
      text: '${app.prefs.getInt('$key.hours') ?? 6}',
    );
    total = TextEditingController(
      text: '${app.prefs.getInt('$key.total') ?? 1}',
    );
  }

  @override
  void dispose() {
    hours.dispose();
    total.dispose();
    super.dispose();
  }

  Future<void> save() async {
    if (saving || !form.currentState!.validate()) return;
    final actor = app.userId;
    setState(() {
      saving = true;
      error = null;
    });
    try {
      if (enabled && !await TaskReminders.instance.requestPermission()) {
        setState(
          () =>
              error =
                  'Habilita las notificaciones de AgroCIC en Android. Tu agenda sigue disponible.',
        );
        return;
      }
      if (app.userId != actor || !mounted) return;
      await app.prefs.setBool('$key.enabled', enabled);
      await app.prefs.setInt('$key.hours', int.parse(hours.text.trim()));
      await app.prefs.setInt('$key.total', int.parse(total.text.trim()));
      await app.refreshTaskReminders();
      if (mounted) showMessage(context, 'Preferencias guardadas.');
    } catch (failure) {
      if (mounted) setState(() => error = errorMessage(failure));
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  String? integer(String? value, int maximum) {
    final number = int.tryParse(value?.trim() ?? '');
    return number != null && number >= 1 && number <= maximum
        ? null
        : 'Escribe un entero entre 1 y $maximum.';
  }

  @override
  Widget build(BuildContext context) => AgroPage(
    title: 'Recordatorios de tareas',
    bottom: PrimaryButton(
      'Guardar preferencias',
      busy: saving,
      onPressed: save,
    ),
    child: Form(
      key: form,
      child: ListView(
        padding: fieldPagePadding,
        children: [
          SwitchListTile(
            value: enabled,
            title: const Text('Recibir recordatorios de tareas'),
            onChanged:
                saving ? null : (value) => setState(() => enabled = value),
          ),
          const Text(
            'El primer aviso se programa a las 00:00 de Perú. La hora de la labor aparece en su detalle.',
          ),
          gap,
          formField(
            'Máximo de avisos por tarea',
            total,
            keyboardType: TextInputType.number,
            validator: (value) => integer(value, 5),
          ),
          formField(
            'Horas entre avisos',
            hours,
            keyboardType: TextInputType.number,
            validator: (value) => integer(value, 168),
          ),
          if (error != null) ErrorPanel(error!),
        ],
      ),
    ),
  );
}

class TaskDetailPage extends StatefulWidget {
  const TaskDetailPage({super.key, required this.task});
  final Json task;
  @override
  State<TaskDetailPage> createState() => _TaskDetailPageState();
}

class _TaskDetailPageState extends State<TaskDetailPage> {
  Json get task => widget.task;
  bool busy = false;
  String? error;
  bool get canRecord =>
      task['field_rule_id'] is String &&
      task['blocked_reason'] == null &&
      ['pending', 'partial'].contains(task['status']);

  Future<void> record(String result) async {
    if (!canRecord || busy) return;
    final app = context.read<AppState>();
    final actor = app.userId;
    final cropId = stringOf(task['crop_id']);
    final taskId = stringOf(task['id']);
    if (actor == null || cropId.isEmpty || taskId.isEmpty) return;
    final category = stringOf(task['category']);
    final steps =
        (app.prefs.getStringList('agrocic.task_steps.$actor.$taskId') ?? [])
            .map(int.tryParse)
            .whereType<int>()
            .toList()
          ..sort();
    final crop = app.crops.where((row) => row['id'] == cropId).firstOrNull;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final saved = await app.queue.save(
        path: '/crops/$cropId/activities',
        cropId: cropId,
        body: {
          'id': const Uuid().v4(),
          'task_id': taskId,
          'title': task['title'],
          'category': category,
          'status': result,
          'performed_at': DateTime.now().toUtc().toIso8601String(),
          'details': {
            if (result != 'skipped' && steps.isNotEmpty)
              'completed_steps': steps,
            if (result != 'skipped' && category == 'fertilization') ...{
              'stage': stringOf(crop?['stage'], 'unknown'),
              'capture_incomplete': true,
            },
          },
        },
      );
      await TaskReminders.instance.cancel(actor, taskId: taskId);
      if (!saved.queued) await app.refresh();
      if (mounted) {
        showMessage(
          context,
          saved.queued
              ? 'Resultado guardado. Se enviará cuando vuelva la conexión.'
              : 'Resultado guardado en el historial.',
        );
        Navigator.pop(context);
      }
    } catch (failure) {
      if (mounted) setState(() => error = errorMessage(failure));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => AgroPage(
    title: stringOf(task['title']),
    child: ListView(
      padding: fieldPagePadding,
      children: [
        const CropContext(),
        gap,
        Surface(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              StatusPill(statusLabels[task['status']] ?? 'Pendiente'),
              gap,
              Text(
                dateLabel(task['due_at']),
                style: Theme.of(context).textTheme.headlineMedium,
              ),
              smallGap,
              Text(categoryLabels[task['category']] ?? 'Labor'),
              if (stringOf(task['notes']).isNotEmpty) ...[
                gap,
                Text(
                  task['notes'] as String,
                  style: TextStyle(color: context.agroColors.muted),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 24),
        if (task['blocked_reason'] case final String reason)
          ErrorPanel(_taskBlockLabel(reason)),
        if (task['field_rule_id'] case final String ruleId)
          _TaskGuide(
            key: ValueKey(ruleId),
            ruleId: ruleId,
            fallback: asJson(task['rule']),
            blocked: task['blocked_reason'] != null,
            taskId: stringOf(task['id']),
            amounts: asJson(task['recommended_amounts']),
          ),
        if (TaskReminders.qaPreviewEnabled &&
            stringOf(task['title']).startsWith('QA ') &&
            task['status'] == 'pending')
          OutlinedButton(
            onPressed: () async {
              final actor = context.read<AppState>().userId;
              if (actor == null) return;
              await TaskReminders.instance.preview(actor, task);
              if (context.mounted) {
                showMessage(context, 'Avisos de prueba preparados.');
              }
            },
            child: const Text('Programar avisos de prueba'),
          ),
        if (canRecord) ...[
          const SectionTitle('¿Cómo quedó esta tarea?'),
          PrimaryButton(
            'La hice',
            busy: busy,
            onPressed: () => record('completed'),
          ),
          smallGap,
          OutlinedButton(
            onPressed: busy ? null : () => record('partial'),
            child: const Text('La hice en parte'),
          ),
          OutlinedButton(
            onPressed: busy ? null : () => record('skipped'),
            child: const Text('No la hice'),
          ),
        ],
        if (error != null) ErrorPanel(error!),
      ],
    ),
  );
}

class _TaskGuide extends StatefulWidget {
  const _TaskGuide({
    super.key,
    required this.ruleId,
    required this.fallback,
    required this.blocked,
    required this.taskId,
    required this.amounts,
  });

  final String ruleId;
  final Json fallback;
  final bool blocked;
  final String taskId;
  final Json amounts;

  @override
  State<_TaskGuide> createState() => _TaskGuideState();
}

class _TaskGuideState extends State<_TaskGuide> {
  late final Future<dynamic> guide;
  late final AppState app;
  late final String stepsKey;
  late Set<String> checked;

  @override
  void initState() {
    super.initState();
    app = context.read<AppState>();
    stepsKey = 'agrocic.task_steps.${app.userId}.${widget.taskId}';
    checked = (app.prefs.getStringList(stepsKey) ?? []).toSet();
    guide = app.downloaded('/field-rules/${widget.ruleId}/guide');
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<dynamic>(
    future: guide,
    builder: (context, snapshot) {
      final rule = snapshot.hasData ? asJson(snapshot.data) : widget.fallback;
      final illustration = asJson(rule['illustration']);
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (rule['version'] case final int version)
            Text('Guía técnica · Versión $version'),
          if (rule['explanation'] case final String reason) ...[
            const SectionTitle('Por qué corresponde a tu parcela'),
            Text(reason),
          ],
          if (rule['work_time'] case final String time when time.length >= 5)
            Text('Hora de la labor · ${time.substring(0, 5)}'),
          if (!widget.blocked) ...[
            if (rule['materials'] case final List materials
                when materials.isNotEmpty) ...[
              const SectionTitle('Materiales y equipos'),
              for (final item in materials) Text('• $item'),
            ],
            if (widget.amounts.isNotEmpty) ...[
              const SectionTitle('Cantidades para tu parcela'),
              for (final item in widget.amounts.entries)
                Text(
                  '${item.key.replaceAll('_', ' ')} · ${asJson(item.value)['value']} ${asJson(item.value)['unit']}',
                ),
            ],
            if (illustration['webp_base64'] case final String content) ...[
              gap,
              ClipRRect(
                borderRadius: BorderRadius.circular(16),
                child: Image.memory(
                  base64Decode(content),
                  semanticLabel: stringOf(illustration['alt_text']),
                  fit: BoxFit.contain,
                  errorBuilder:
                      (_, __, ___) =>
                          const Text('La ilustración no está disponible.'),
                ),
              ),
            ],
            if (rule['steps'] case final List steps) ...[
              const SectionTitle('Pasos aprobados'),
              for (final (index, instruction) in steps.indexed)
                ExpansionTile(
                  title: Text('Paso ${index + 1}'),
                  subtitle:
                      checked.contains('$index')
                          ? const Text('Completado')
                          : null,
                  children: [
                    Text(stringOf(instruction)),
                    CheckboxListTile(
                      title: const Text('Marcar paso completado'),
                      value: checked.contains('$index'),
                      onChanged: (value) {
                        setState(() {
                          if (value == true) {
                            checked.add('$index');
                          } else {
                            checked.remove('$index');
                          }
                        });
                        app.prefs.setStringList(stepsKey, checked.toList());
                      },
                    ),
                  ],
                ),
            ],
            if (rule['warnings'] case final List warnings
                when warnings.isNotEmpty) ...[
              const SectionTitle('Advertencias'),
              for (final warning in warnings) Text('• $warning'),
            ],
            if (rule['tip'] case final String tip) Text(tip),
          ],
          if (snapshot.connectionState == ConnectionState.waiting)
            const Text('Cargando guía…'),
          if (snapshot.hasError)
            const Text('Conéctate para descargar la guía completa.'),
          gap,
        ],
      );
    },
  );
}

class PlanFormPage extends StatefulWidget {
  const PlanFormPage({
    super.key,
    this.plan,
    this.template,
    this.inline = false,
    this.onSaved,
    this.onClose,
  });
  final Json? plan;
  final Json? template;
  final bool inline;
  final VoidCallback? onSaved, onClose;
  @override
  State<PlanFormPage> createState() => _PlanFormPageState();
}

class _PlanFormPageState extends State<PlanFormPage> {
  final setupId = const Uuid().v4();
  final notes = TextEditingController();
  final lastApplication = TextEditingController();
  final objective = TextEditingController();
  final age = TextEditingController();
  final density = TextEditingController();
  final targetYield = TextEditingController();
  final transplant = TextEditingController();
  final preflower = TextEditingController();
  final terrain = TextEditingController();
  final stageNotes = TextEditingController();
  final area = TextEditingController();
  final variety = TextEditingController();
  static const targets = [
    10,
    20,
    30,
    40,
    50,
    60,
    70,
    80,
    90,
    100,
    110,
    120,
    200,
  ];
  static const sourceGroups = [
    [
      'Urea',
      'Sullfato de amonio',
      'Fosfato diamonico',
      'Molimax (20-20-20)',
      'Guano de isla',
      'Molimax frutales',
      'Yaramila complex',
      'Yaramila Hydran',
      'Compost',
      'Nitrato de amonio',
      'Compomaster',
    ],
    [
      'Fosfato diamonico',
      'Super fosfato triple',
      'Molimax (20-20-20)',
      'Roca fosforica',
      'Yaramila complex',
      'Yaramila Hydran',
      'Guano de isla',
      'Molimax frutales',
      'Compomaster',
    ],
    [
      'Cloruro de potasio',
      'Sulfato de potasio',
      'Molimax (20-20-20)',
      'Salitre',
      'K-Mag / Sulpomag',
      'Yaramila complex',
      'Yaramila Hydran',
      'Compomaster',
      'Molimax frutales',
    ],
  ];
  int? applicationCount;
  final sources = <String?>[null, null, null];
  final completedApplications = TextEditingController();
  final applied = <Json>[];
  String ageUnit = 'months';
  String stage = 'unknown';
  String? stageQuestionnaireId;
  int page = 0;
  String? modality;
  String? experience;
  late Future<dynamic> applications;
  late final Json crop;
  String? error;
  bool busy = false;
  @override
  void initState() {
    super.initState();
    final state = context.read<AppState>();
    crop = state.crop ?? {};
    area.text = stringOf(crop['area_ha']);
    variety.text = stringOf(crop['variety']);
    stage = stringOf(crop['stage'], 'unknown');
    applications =
        crop.isEmpty
            ? Future.value(<dynamic>[])
            : state.downloaded(
              '/crops/${crop['id']}/activities',
              offlineDefault: <dynamic>[],
            );
    final base = widget.plan ?? widget.template;
    if (base != null) {
      notes.text = stringOf(base['notes']);
      final details = asJson(base['details']);
      final previousDate = DateTime.tryParse(
        stringOf(details['last_application']),
      );
      lastApplication.text =
          previousDate?.toIso8601String().substring(0, 10) ?? '';
      objective.text = stringOf(details['goal'] ?? details['objective']);
      age.text = stringOf(details['age_months']);
      density.text = stringOf(details['plants_per_ha']);
      targetYield.text = stringOf(details['target_yield_qq_ha']);
      applicationCount = int.tryParse(stringOf(details['application_count']));
      if (![2, 3, 4, 5].contains(applicationCount)) applicationCount = null;
      final previousSources = details['fertilizer_sources'];
      if (previousSources is List) {
        for (var i = 0; i < 3 && i < previousSources.length; i++) {
          if (sourceGroups[i].contains(previousSources[i])) {
            sources[i] = previousSources[i] as String;
          }
        }
      }
      completedApplications.text = stringOf(details['completed_applications']);
      applied.addAll(
        asList(
          details['applied_fertilizers'],
        ).map((e) => Map<String, dynamic>.from(e)),
      );
      transplant.text = stringOf(details['transplanted_on']);
      preflower.text = stringOf(details['last_preflowering_on']);
      terrain.text = stringOf(details['terrain']);
      stageNotes.text = stringOf(details['stage_observations']);
      stageQuestionnaireId = details['stage_questionnaire_id'] as String?;
      if (['organic', 'chemical'].contains(details['fertilization_mode'])) {
        modality = details['fertilization_mode'] as String;
      }
      if (['none', 'previous'].contains(details['application_history'])) {
        experience = details['application_history'] as String;
      }
    }
  }

  @override
  void dispose() {
    notes.dispose();
    lastApplication.dispose();
    completedApplications.dispose();
    objective.dispose();
    for (final field in [
      age,
      density,
      targetYield,
      transplant,
      preflower,
      terrain,
      stageNotes,
      area,
      variety,
    ]) {
      field.dispose();
    }
    super.dispose();
  }

  Future<void> save() async {
    if (busy) return;
    final areaText = area.text.trim().replaceAll(',', '.');
    final areaValue = double.tryParse(areaText);
    if (areaText.isNotEmpty &&
        (areaValue == null ||
            !areaValue.isFinite ||
            areaValue < 0.0001 ||
            areaValue > 10000000)) {
      setState(() {
        page = 0;
        error = 'Indica una extensión válida en hectáreas.';
      });
      return;
    }
    final yieldText = targetYield.text.trim().replaceAll(',', '.');
    final yieldValue = double.tryParse(yieldText);
    if (yieldText.isNotEmpty &&
        (yieldValue == null || !yieldValue.isFinite || yieldValue <= 0)) {
      setState(() {
        page = 7;
        error = 'Escribe un rendimiento objetivo positivo en qq/ha.';
      });
      return;
    }
    for (final field in [age, density]) {
      if (field.text.trim().isNotEmpty &&
          (int.tryParse(field.text.trim()) ?? -1) <
              (field == density ? 1 : 0)) {
        setState(() {
          page = field == age ? 2 : 6;
          error = 'Escribe valores enteros válidos para edad y densidad.';
        });
        return;
      }
    }
    setState(() {
      busy = true;
      error = null;
    });
    final state = context.read<AppState>();
    final cropId = crop['id'] as String;
    final body = <String, dynamic>{
      'notes': notes.text.trim(),
      'details': {
        ...asJson((widget.plan ?? widget.template)?['details']),
        'last_application':
            lastApplication.text.trim().isEmpty
                ? null
                : lastApplication.text.trim(),
        'goal': objective.text.trim(),
        'age_months':
            int.tryParse(age.text.trim()) == null
                ? null
                : int.parse(age.text.trim()) * (ageUnit == 'years' ? 12 : 1),
        'plants_per_ha': int.tryParse(density.text.trim()),
        'target_yield_qq_ha': yieldValue,
        'transplanted_on': transplant.text.isEmpty ? null : transplant.text,
        'last_preflowering_on': preflower.text.isEmpty ? null : preflower.text,
        'terrain': terrain.text.trim(),
        'stage_observations': stageNotes.text.trim(),
        'fertilization_mode': modality,
        'application_history': experience,
        'application_count': applicationCount,
        'fertilizer_sources':
            modality == 'chemical' ? sources.whereType<String>().toList() : [],
        'completed_applications':
            experience == 'previous'
                ? int.tryParse(completedApplications.text)
                : null,
        'applied_fertilizers':
            experience == 'previous'
                ? applied
                    .where(
                      (e) =>
                          stringOf(e['name']).isNotEmpty &&
                          (double.tryParse(stringOf(e['kg'])) ?? 0) > 0,
                    )
                    .map(
                      (e) => {
                        'name': e['name'],
                        'kg': double.parse(stringOf(e['kg'])),
                      },
                    )
                    .toList()
                : [],
        'stage_questionnaire_id': stageQuestionnaireId,
      },
    };
    try {
      final result = asJson(
        await state.api.patch('/crops/$cropId/fertilization-setup', {
          'plan_id': widget.plan?['id'] ?? setupId,
          'plan': body,
          'parcel': {
            'area_ha': areaValue,
            'stage': stage,
            'variety': variety.text.trim(),
          },
        }),
      );
      await state.refresh();
      if (mounted) {
        final calculated = result['calculation_status'] == 'calculated';
        showMessage(
          context,
          calculated
              ? 'Tu recomendación está disponible en Aplicar.'
              : 'Configuración guardada.',
        );
        if (widget.inline) {
          widget.onSaved?.call();
        } else {
          Navigator.pop(context);
        }
      }
    } catch (failure) {
      if (mounted) setState(() => error = errorMessage(failure));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget planDate(String label, TextEditingController field) => ListTile(
    contentPadding: EdgeInsets.zero,
    title: Text(label),
    subtitle: Text(field.text.isEmpty ? 'Por completar' : field.text),
    trailing:
        field.text.isEmpty
            ? const Icon(Icons.calendar_today_outlined)
            : IconButton(
              tooltip: 'Quitar fecha',
              icon: const Icon(Icons.clear),
              onPressed: () => setState(field.clear),
            ),
    onTap: () async {
      final date = await showDatePicker(
        context: context,
        initialDate: DateTime.tryParse(field.text) ?? DateTime.now(),
        firstDate: DateTime(1900),
        lastDate: DateTime.now(),
      );
      if (date != null && mounted) {
        setState(() => field.text = date.toIso8601String().substring(0, 10));
      }
    },
  );

  Future<void> checkStage() async {
    final answer = await Navigator.of(context).push<Json>(
      MaterialPageRoute(
        builder: (_) => StageQuestionnairePage(cropId: stringOf(crop['id'])),
      ),
    );
    if (!mounted || answer == null) return;
    setState(() {
      stage = stringOf(answer['stage'], stage);
      stageQuestionnaireId = answer['version_id'] as String?;
    });
  }

  Widget _choice(
    String label,
    String? value,
    Map<String, String> choices,
    ValueChanged<String?> change,
  ) => DropdownButtonFormField<String>(
    key: ValueKey(label),
    initialValue: choices.containsKey(value) ? value : null,
    isExpanded: true,
    decoration: InputDecoration(labelText: label),
    items: [
      for (final e in choices.entries)
        DropdownMenuItem(value: e.key, child: Text(e.value)),
    ],
    onChanged: change,
  );

  @override
  Widget build(BuildContext context) {
    final questions = <(String, String, Widget)>[
      (
        '¿Cuántas hectáreas tiene tu parcela?',
        area.text,
        formField(
          'Hectáreas',
          area,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
        ),
      ),
      (
        '¿Qué variedad de café cultivas?',
        variety.text,
        formField('Variedad', variety),
      ),
      (
        '¿Qué edad tiene tu cafetal?',
        '${age.text} ${ageUnit == "years" ? "años" : "meses"}',
        Column(
          children: [
            formField('Edad', age, keyboardType: TextInputType.number),
            _choice('Unidad', ageUnit, {
              'months': 'Meses',
              'years': 'Años',
            }, (v) => setState(() => ageUnit = v ?? 'months')),
          ],
        ),
      ),
      (
        '¿Cómo es el terreno de tu parcela?',
        terrain.text,
        formField('Topografía o pendiente', terrain),
      ),
      (
        '¿En qué etapa está tu cultivo?',
        stageLabels[stage] ?? 'Por confirmar',
        Column(
          children: [
            _choice(
              'Etapa',
              stage,
              stageLabels,
              (v) => setState(() {
                stage = v ?? 'unknown';
                stageQuestionnaireId = null;
              }),
            ),
            TextButton(
              onPressed: checkStage,
              child: const Text('Ayúdame a reconocer la etapa'),
            ),
            formField(
              'Señales que observas (opcional)',
              stageNotes,
              maxLines: 2,
            ),
          ],
        ),
      ),
      (
        '¿Cómo piensas fertilizar tu cultivo?',
        modality == 'chemical'
            ? 'Convencional'
            : modality == 'organic'
            ? 'Orgánica'
            : 'Por confirmar',
        _choice(
          'Modalidad',
          modality,
          {'chemical': 'Convencional', 'organic': 'Orgánica'},
          (v) => setState(() {
            if (modality != v) {
              for (var i = 0; i < 3; i++) {
                sources[i] = null;
              }
            }
            modality = v;
          }),
        ),
      ),
      (
        '¿Cuántas plantas tienes por hectárea?',
        density.text,
        formField('Plantas/ha', density, keyboardType: TextInputType.number),
      ),
      (
        '¿Cuál es tu meta de producción por hectárea?',
        targetYield.text,
        _choice('Meta oficial', targetYield.text, {
          for (final n in targets) n.toString(): '$n qq/ha',
        }, (v) => setState(() => targetYield.text = v ?? '')),
      ),
      (
        '¿Cuándo trasplantaste el café?',
        transplant.text,
        planDate('Fecha de trasplante', transplant),
      ),
      (
        '¿Ya fertilizaste esta campaña?',
        experience == 'previous'
            ? 'Sí, quiero continuar'
            : experience == 'none'
            ? 'Todavía no'
            : 'Por confirmar',
        _choice('Aplicaciones anteriores', experience, {
          'none': 'Todavía no',
          'previous': 'Sí, quiero continuar',
        }, (v) => setState(() => experience = v)),
      ),
      (
        '¿Cuándo fue la última vez que fertilizaste?',
        lastApplication.text,
        planDate('Última aplicación', lastApplication),
      ),
      (
        '¿Cuándo observaste la última prefloración?',
        preflower.text,
        planDate('Última prefloración', preflower),
      ),
      (
        '¿Qué nombre quieres darle a tu plan?',
        objective.text,
        formField('Nombre del plan', objective),
      ),
      (
        '¿Hay algo más que quieras contarme?',
        notes.text,
        formField('Observaciones', notes, maxLines: 3),
      ),
      (
        '¿Cuántos abonamientos harás en toda la campaña?',
        applicationCount?.toString() ?? '',
        _choice('Abonamientos', applicationCount?.toString(), {
          for (final n in [2, 3, 4, 5]) n.toString(): '$n',
        }, (v) => setState(() => applicationCount = int.tryParse(v ?? ''))),
      ),
      (
        '¿Qué fertilizantes tienes disponibles?',
        sources.whereType<String>().join(', '),
        Column(
          children: [
            if (modality == 'chemical')
              for (var i = 0; i < 3; i++)
                _choice(
                  [
                    'Fuente nitrogenada',
                    'Fuente fosforada',
                    'Fuente potásica',
                  ][i],
                  sources[i],
                  {for (final name in sourceGroups[i]) name: name},
                  (v) => setState(() => sources[i] = v),
                ),
            if (modality == 'organic')
              const Text(
                'El equipo está preparando la fórmula orgánica independiente; tus datos se conservarán.',
              ),
          ],
        ),
      ),
      if (experience == 'previous')
        (
          '¿Qué fertilizantes aplicaste anteriormente?',
          applied.map((e) => "${e['name']} · ${e['kg']} kg").join(', '),
          Column(
            children: [
              formField(
                'Abonamientos ya realizados',
                completedApplications,
                keyboardType: TextInputType.number,
              ),
              const Text(
                'Registra los kilogramos reales aplicados en toda la parcela.',
              ),
              for (var i = 0; i < applied.length; i++) ...[
                _choice(
                  'Fertilizante aplicado ${i + 1}',
                  applied[i]['name'] as String?,
                  {
                    for (final name in {
                      ...sourceGroups.expand((g) => g),
                      'Magnocal',
                      'Ulexita',
                      'Sulfato de Cobre',
                      'Sulfato de Zinc',
                      'Sulfato de Manganeso',
                    })
                      name: name,
                  },
                  (v) => setState(() => applied[i]['name'] = v),
                ),
                TextFormField(
                  initialValue: stringOf(applied[i]['kg']),
                  decoration: const InputDecoration(
                    labelText: 'Kilogramos aplicados',
                  ),
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  onChanged: (v) => applied[i]['kg'] = v,
                ),
                TextButton(
                  onPressed: () => setState(() => applied.removeAt(i)),
                  child: const Text('Quitar producto'),
                ),
              ],
              OutlinedButton(
                onPressed:
                    () => setState(() => applied.add({'name': '', 'kg': ''})),
                child: const Text('Agregar producto'),
              ),
              FutureBuilder(
                future: applications,
                builder:
                    (context, snapshot) => Column(
                      children: [
                        for (final a in asList(
                          snapshot.data,
                        ).where((row) => row['category'] == 'fertilization'))
                          ListTile(
                            title: Text(stringOf(a['title'])),
                            subtitle: Text(dateLabel(a['performed_at'])),
                          ),
                      ],
                    ),
              ),
            ],
          ),
        ),
    ];
    final step = page.clamp(0, questions.length).toInt();
    final done = step == questions.length;
    final button = PrimaryButton(
      done ? 'Guardar mi plan' : 'Confirmar',
      busy: busy,
      onPressed: () {
        if (done) {
          save();
        } else {
          setState(() {
            page++;
            error = null;
          });
        }
      },
    );
    final body = Stack(
      children: [
        Positioned.fill(child: ColoredBox(color: context.agroColors.softGreen)),
        Positioned.fill(
          child: CustomPaint(
            painter: _FieldWallpaper(
              context.agroColors.accent.withValues(alpha: .14),
            ),
          ),
        ),
        ListView(
          key: ValueKey(step),
          reverse: true,
          padding: fieldPagePadding,
          children:
              <Widget>[
                _chatBubble(
                  context,
                  Row(
                    children: <Widget>[
                      Image.asset(
                        'assets/images/gallito.webp',
                        width: 42,
                        height: 42,
                      ),
                      const SizedBox(width: 10),
                      const Expanded(
                        child: Text(
                          '¡Hola! Te haré preguntas cortas. Conservaremos tus datos anteriores.',
                        ),
                      ),
                    ],
                  ),
                ),
                LinearProgressIndicator(value: step / questions.length),
                if (step > 0)
                  TextButton.icon(
                    onPressed: () => setState(() => page--),
                    icon: const Icon(Icons.arrow_back),
                    label: const Text('Atrás'),
                  ),
                for (var i = 0; i < step; i++) ...[
                  _chatBubble(context, Text(questions[i].$1)),
                  _chatBubble(
                    context,
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        Flexible(
                          child: Text(
                            questions[i].$2.trim().isEmpty
                                ? 'Sin registrar'
                                : questions[i].$2,
                          ),
                        ),
                        TextButton(
                          onPressed: () => setState(() => page = i),
                          child: const Text('Editar'),
                        ),
                      ],
                    ),
                    farmer: true,
                  ),
                ],
                if (!done) ...[
                  _chatBubble(
                    context,
                    Text(
                      questions[step].$1,
                      style: const TextStyle(fontWeight: FontWeight.bold),
                    ),
                  ),
                  _chatBubble(context, questions[step].$3),
                  TextButton(
                    onPressed: () => setState(() => page++),
                    child: const Text('No lo sé / Omitir'),
                  ),
                ] else
                  _chatBubble(
                    context,
                    const Text(
                      '¡Ya tenemos tus datos! Guarda la configuración y AgroCIC buscará las referencias disponibles. Subir un análisis de suelo propio es opcional.',
                    ),
                  ),
                if (error != null) ErrorPanel(error!),
              ].reversed.toList(),
        ),
      ],
    );
    if (widget.inline) {
      return Column(
        children: [
          if (widget.onClose != null)
            Align(
              alignment: Alignment.centerRight,
              child: TextButton(
                onPressed: busy ? null : widget.onClose,
                child: const Text('Continuar después'),
              ),
            ),
          Expanded(child: body),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: button,
          ),
        ],
      );
    }
    return AgroPage(
      title: 'Asistente de campo',
      subtitle:
          'Pregunta ${done ? questions.length : step + 1} de ${questions.length}',
      bottom: button,
      child: body,
    );
  }
}

class StageQuestionnairePage extends StatefulWidget {
  const StageQuestionnairePage({super.key, required this.cropId});
  final String cropId;

  @override
  State<StageQuestionnairePage> createState() => _StageQuestionnairePageState();
}

class _StageQuestionnairePageState extends State<StageQuestionnairePage> {
  late final Future<dynamic> questionnaire;
  final answers = <String, String>{};
  Json? suggestion;
  String? message;
  bool busy = false;
  String get endpoint => '/crops/${widget.cropId}/stage-questionnaire';

  @override
  void initState() {
    super.initState();
    questionnaire = context.read<AppState>().downloaded(
      endpoint,
      offlineDefault: const <String, dynamic>{},
    );
  }

  Future<void> evaluate(Json definition) async {
    if (busy) return;
    setState(() {
      busy = true;
      message = null;
      suggestion = null;
    });
    try {
      final result = asJson(
        await context.read<AppState>().api.post(endpoint, {
          'version_id': definition['id'],
          'answers': answers,
        }),
      );
      if (!mounted) return;
      setState(() {
        if (result['stage'] == null) {
          message = 'Las respuestas requieren confirmación del equipo técnico.';
        } else {
          suggestion = result;
        }
      });
    } catch (error) {
      if (mounted) setState(() => message = errorMessage(error));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => AgroPage(
    title: 'Reconoce la etapa',
    child: FutureBuilder(
      future: questionnaire,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError) return ErrorPanel(errorMessage(snapshot.error!));
        final definition = asJson(snapshot.data);
        final questions = asList(definition['questions']);
        if (questions.isEmpty) {
          return const Center(
            child: Padding(
              padding: fieldPagePadding,
              child: Text(
                'El equipo técnico todavía no ha publicado preguntas para confirmar la etapa. Puedes seleccionar la etapa que conoces o dejarla por confirmar.',
              ),
            ),
          );
        }
        return ListView(
          padding: fieldPagePadding,
          children: [
            for (final question in questions) ...[
              Text(stringOf(question['prompt'])),
              smallGap,
              DropdownButtonFormField<String>(
                initialValue: answers[question['id']],
                isExpanded: true,
                decoration: const InputDecoration(labelText: 'Tu respuesta'),
                items: [
                  for (final option in asList(question['options']))
                    DropdownMenuItem(
                      value: stringOf(option['id']),
                      child: Text(stringOf(option['label'])),
                    ),
                ],
                onChanged:
                    busy
                        ? null
                        : (value) => setState(() {
                          if (value != null) {
                            answers[stringOf(question['id'])] = value;
                          }
                          suggestion = null;
                          message = null;
                        }),
              ),
              gap,
            ],
            PrimaryButton(
              'Consultar etapa',
              busy: busy,
              onPressed:
                  answers.length == questions.length
                      ? () => evaluate(definition)
                      : null,
            ),
            if (message != null) ...[gap, Text(message!)],
            if (suggestion != null) ...[
              gap,
              Text('Etapa sugerida · ${stageLabels[suggestion!['stage']]}'),
              TextButton(
                onPressed: () => Navigator.pop(context, suggestion),
                child: const Text('Usar esta etapa'),
              ),
            ],
          ],
        );
      },
    ),
  );
}

class PlanDetailPage extends StatelessWidget {
  const PlanDetailPage({super.key, required this.id, required this.cropId});
  final String id;
  final String cropId;
  @override
  Widget build(BuildContext context) {
    final api = context.read<AppState>().api;
    return AgroPage(
      title: 'Plan de fertilización',
      child: RemoteBody(
        load: () => api.get('/crops/$cropId/plans'),
        builder: (data, reload) {
          final matches = asList(data).where((plan) => plan['id'] == id);
          if (matches.isEmpty) {
            return const ListBody(
              children: [
                EmptyState(
                  title: 'Plan no disponible',
                  message:
                      'Vuelve a tu agenda para comprobar los planes actuales.',
                ),
              ],
            );
          }
          final plan = matches.first;
          final details = asJson(plan['details']);
          final approved = plan['status'] == 'approved';
          final parcel =
              context
                  .read<AppState>()
                  .crops
                  .where((item) => item['id'] == cropId)
                  .firstOrNull ??
              <String, dynamic>{};
          return ListView(
            padding: fieldPagePadding,
            children: [
              CropContext(crop: parcel),
              Surface(
                child: ExpansionTile(
                  title: const Text('Mi parcela'),
                  children: [
                    if (parcel['photo_path'] case final String path)
                      SignedPhoto(path),
                    ListTile(
                      title: const Text('Etapa'),
                      subtitle: Text(
                        stageLabels[parcel['stage']] ?? 'Por confirmar',
                      ),
                    ),
                    ListTile(
                      title: const Text('Fecha de trasplante'),
                      subtitle: Text(
                        stringOf(details['transplanted_on'], 'Por completar'),
                      ),
                    ),
                    ListTile(
                      title: const Text('Densidad'),
                      subtitle: Text(
                        details['plants_per_ha'] == null
                            ? 'Por completar'
                            : '${details['plants_per_ha']} plantas/ha',
                      ),
                    ),
                    ListTile(
                      title: const Text('Modalidad'),
                      subtitle: Text(switch (details['fertilization_mode']) {
                        'organic' => 'Orgánica',
                        'chemical' => 'Convencional',
                        _ => 'Por completar',
                      }),
                    ),
                    if (approved)
                      TextButton(
                        onPressed: () async {
                          await pushPage(context, PlanFormPage(template: plan));
                          reload();
                        },
                        child: const Text(
                          'Personalizar mi plan de fertilización',
                        ),
                      ),
                  ],
                ),
              ),
              gap,
              Surface(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    StatusPill(
                      statusLabels[plan['status']] ?? 'Borrador',
                      orange: !approved,
                    ),
                    gap,
                    Text(
                      approved ? 'Plan revisado' : 'Información en preparación',
                      style: Theme.of(context).textTheme.headlineMedium,
                    ),
                    smallGap,
                    Text(
                      approved
                          ? 'Revisado el ${dateLabel(plan['reviewed_at'])}'
                          : 'Creado el ${dateLabel(plan['created_at'])}',
                      style: TextStyle(color: context.agroColors.muted),
                    ),
                    if (stringOf(plan['notes']).isNotEmpty) ...[
                      gap,
                      Text(plan['notes'] as String),
                    ],
                    if (stringOf(plan['review_notes']).isNotEmpty) ...[
                      gap,
                      Text(
                        'Respuesta del agrónomo',
                        style: TextStyle(
                          color: context.agroColors.accent,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      smallGap,
                      Text(plan['review_notes'] as String),
                    ],
                  ],
                ),
              ),
              if (details.isNotEmpty) ...[
                const SectionTitle('Datos y recomendaciones'),
                Surface(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children:
                        {
                              'stage': 'Etapa',
                              'area_ha': 'Superficie (ha)',
                              'terrain': 'Terreno',
                              'variety': 'Variedad',
                              'age_months': 'Edad (meses)',
                              'plants_per_ha': 'Densidad (plantas/ha)',
                              'transplanted_on': 'Trasplante',
                              'last_preflowering_on': 'Última prefloración',
                              'application_count': 'Abonamientos',
                              'target_yield_qq_ha': 'Meta (qq/ha)',
                              'fertilizer_sources': 'Fertilizantes',
                              'stage_observations': 'Observaciones',
                              'goal': 'Objetivo',
                              'notes': 'Notas',
                            }.entries
                            .where(
                              (e) =>
                                  details[e.key] != null &&
                                  details[e.key] != '',
                            )
                            .map(
                              (e) => Padding(
                                padding: const EdgeInsets.only(bottom: 10),
                                child: Text(
                                  '${e.value}: ${e.key == "stage"
                                      ? stageLabels[details[e.key]] ?? "Por confirmar"
                                      : details[e.key] is List
                                      ? (details[e.key] as List).join(", ")
                                      : details[e.key]}',
                                ),
                              ),
                            )
                            .toList(),
                  ),
                ),
              ],
              if (plan['soil_analysis_path'] != null) ...[
                gap,
                ActionRow(
                  icon: Icons.description_outlined,
                  title: 'Análisis de suelo adjunto',
                  subtitle: 'Archivo privado del cultivo',
                  onTap:
                      () => pushPage(
                        context,
                        PrivateDocumentPage(
                          path: plan['soil_analysis_path'] as String,
                        ),
                      ),
                ),
              ],
              const SizedBox(height: 24),
              if (approved)
                PrimaryButton(
                  'Preparar mi aplicación',
                  orange: true,
                  onPressed:
                      () => pushPage(context, ApplicationGuidePage(plan: plan)),
                )
              else if (plan['status'] == 'draft' ||
                  plan['status'] == 'changes_requested') ...[
                OutlinedButton(
                  onPressed: () async {
                    await pushPage(context, PlanFormPage(plan: plan));
                    reload();
                  },
                  child: const Text('Personalizar mi plan'),
                ),
              ] else
                const Surface(
                  child: Text(
                    'Consulta la recomendación automática en Aplicar. Los análisis de suelo se revisan por separado.',
                  ),
                ),
            ],
          );
        },
      ),
    );
  }
}

class ApplicationGuidePage extends StatefulWidget {
  const ApplicationGuidePage({super.key, required this.plan});
  final Json plan;
  @override
  State<ApplicationGuidePage> createState() => _ApplicationGuidePageState();
}

class _ApplicationGuidePageState extends State<ApplicationGuidePage> {
  final checked = [false, false, false];
  @override
  Widget build(BuildContext context) => AgroPage(
    title: 'Antes de aplicar',
    subtitle: 'Revisa las indicaciones de tu plan y prepara la labor.',
    child: ListView(
      padding: fieldPagePadding,
      children: [
        const CropContext(),
        gap,
        Surface(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const StatusPill('Plan revisado'),
              gap,
              Text(
                stringOf(
                  widget.plan['review_notes'] ?? widget.plan['notes'],
                  'Consulta las indicaciones de tu plan revisado.',
                ),
              ),
              if (asJson(widget.plan['details'])['instructions'] != null) ...[
                gap,
                Text(asJson(widget.plan['details'])['instructions'].toString()),
              ],
            ],
          ),
        ),
        const SectionTitle('Preparación'),
        for (var index = 0; index < checked.length; index++)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Surface(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              child: CheckboxListTile(
                value: checked[index],
                title: Text(
                  [
                    'Leí el plan revisado y la etiqueta del producto.',
                    'Tengo los materiales y la protección necesarios.',
                    'Revisé las condiciones actuales de la parcela.',
                  ][index],
                ),
                controlAffinity: ListTileControlAffinity.leading,
                onChanged:
                    (value) => setState(() => checked[index] = value ?? false),
              ),
            ),
          ),
        gap,
        Text(
          'Marca el resultado en la tarea de fertilización cuando aparezca en Aplicar.',
          style: TextStyle(color: context.agroColors.muted),
        ),
      ],
    ),
  );
}

class PrivateDocumentPage extends StatelessWidget {
  const PrivateDocumentPage({super.key, required this.path});
  final String path;
  @override
  Widget build(BuildContext context) => AgroPage(
    title: 'Documento del cultivo',
    child: ListView(
      padding: fieldPagePadding,
      children: [
        if (!path.toLowerCase().endsWith('.pdf'))
          SignedPhoto(path, height: 350)
        else
          const EmptyState(
            title: 'Análisis de suelo',
            message: 'Abre el archivo en tu navegador con un enlace temporal.',
            icon: Icons.picture_as_pdf_outlined,
          ),
        gap,
        PrimaryButton(
          'Abrir documento',
          onPressed: () async {
            try {
              final url = await context.read<AppState>().api.signedUrl(path);
              await openDocumentUrl(url);
            } catch (failure) {
              if (context.mounted) showMessage(context, errorMessage(failure));
            }
          },
        ),
      ],
    ),
  );
}

Future<void> openDocumentUrl(String url) async {
  final uri = Uri.tryParse(url);
  if (uri == null || uri.scheme != 'https') {
    throw Exception('No se pudo obtener un enlace seguro.');
  }
  final result = await launchUrl(uri, mode: LaunchMode.externalApplication);
  if (!result) throw Exception('No se pudo abrir el documento.');
}
