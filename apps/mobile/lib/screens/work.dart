import 'dart:convert';
import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';
import 'package:uuid/uuid.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../core/task_reminders.dart';
import '../widgets/ui.dart';
import '../widgets/realtime_body.dart';
import 'reports.dart';
import 'parcel_services.dart';

String _limaDay(dynamic value) =>
    DateTime.tryParse(stringOf(value))
        ?.toUtc()
        .subtract(const Duration(hours: 5))
        .toIso8601String()
        .substring(0, 10) ??
    '';

class FieldAssistantPage extends StatefulWidget {
  const FieldAssistantPage({super.key});
  @override
  State<FieldAssistantPage> createState() => _FieldAssistantPageState();
}

class _FieldAssistantPageState extends State<FieldAssistantPage> {
  final message = TextEditingController();
  Json? answer;
  String? error;
  bool busy = false;

  @override
  void dispose() {
    message.dispose();
    super.dispose();
  }

  Future<void> ask() async {
    if (busy || message.text.trim().isEmpty) return;
    final app = context.read<AppState>();
    setState(() {
      busy = true;
      error = null;
      answer = null;
    });
    try {
      final value = asJson(
        await app.api.post('/assistant', {
          'message': message.text.trim(),
          'crop_id': app.selectedCropId,
        }),
      );
      if (mounted) setState(() => answer = value);
    } catch (failure) {
      if (mounted) setState(() => error = errorMessage(failure));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => AgroPage(
    title: 'Consulta de campo',
    child: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const CropContext(),
        gap,
        formField(
          '¿Qué quieres consultar?',
          message,
          maxLines: 3,
          hint: '¿Qué me toca hacer hoy?',
        ),
        PrimaryButton('Consultar', busy: busy, onPressed: ask),
        if (error != null) ...[gap, ErrorPanel(error!)],
        if (answer case final result?) ...[
          gap,
          Surface(child: Text(stringOf(result['message']))),
          if (result['kind'] == 'activity_draft') ...[
            gap,
            Text('Fecha propuesta · ${asJson(result['draft'])['date']}'),
            PrimaryButton(
              'Revisar la aplicación',
              onPressed:
                  () => pushPage(
                    context,
                    ActivityFormPage(draft: asJson(result['draft'])),
                  ),
            ),
          ],
          for (final task in asList(result['tasks']))
            ActionRow(
              icon: Icons.calendar_today,
              title: stringOf(task['title']),
              subtitle: dateLabel(task['due_at']),
              onTap: () async {
                final app = context.read<AppState>();
                try {
                  final actual = asJson(
                    await app.api.get('/tasks/${task['id']}'),
                  );
                  if (context.mounted) {
                    await pushPage(context, TaskDetailPage(task: actual));
                  }
                } catch (failure) {
                  if (context.mounted) {
                    showMessage(context, errorMessage(failure));
                  }
                }
              },
            ),
        ],
      ],
    ),
  );
}

class WorkTab extends StatelessWidget {
  const WorkTab({super.key, this.refreshRevision = 0});
  final int refreshRevision;
  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final cropId = state.selectedCropId;
    if (cropId == null) {
      return const Padding(
        padding: EdgeInsets.all(24),
        child: EmptyState(
          title: 'Primero, un cultivo',
          message:
              'Registra una parcela desde Inicio para organizar sus labores.',
        ),
      );
    }
    final agendaPath = '/crops/$cropId/agenda';
    final plansPath = '/crops/$cropId/plans';
    final savedAgenda = state.cachedDownload(agendaPath);
    final savedPlans = state.cachedDownload(plansPath);
    return RealtimeBody(
      key: ValueKey(cropId),
      table: 'soil_workspace_revision',
      accountScoped: true,
      revision: state.recordsRevision + refreshRevision,
      initialData:
          savedAgenda != null && savedPlans != null
              ? [savedAgenda, savedPlans]
              : null,
      loadingView: ListView(
        padding: const EdgeInsets.fromLTRB(20, 10, 20, 100),
        children: [
          Text('Aplicar', style: Theme.of(context).textTheme.headlineMedium),
          gap,
          const CropContext(),
          const SectionTitle('Agenda de la parcela'),
          const Text(
            'Las próximas labores aparecerán al sincronizar esta parcela.',
          ),
        ],
      ),
      load:
          () => Future.wait([
            state.downloaded(agendaPath).then((data) {
              state.refreshTaskReminders();
              return data;
            }),
            state.downloaded(plansPath),
          ]),
      builder: (data, reload) {
        final agenda = asJson((data as List)[0]);
        final calculation = asJson(agenda['calculation']);
        final tasks =
            asList(agenda['tasks'])
                .where(
                  (task) =>
                      !state.queue.items.any(
                        (item) => asJson(item['body'])['task_id'] == task['id'],
                      ),
                )
                .toList();
        final plans =
            asList(data[1]).toList()..sort(
              (a, b) => stringOf(
                b['updated_at'],
              ).compareTo(stringOf(a['updated_at'])),
            );
        final currentPlan = plans.firstOrNull;
        final planDetails = asJson(currentPlan?['details']);
        final canEdit = [
          'draft',
          'changes_requested',
        ].contains(currentPlan?['status']);
        Future<void> editPlan() async {
          await pushPage(
            context,
            PlanFormPage(
              plan: canEdit ? currentPlan : null,
              template: canEdit ? null : currentPlan,
            ),
          );
          if (context.mounted) reload();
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
        return ListView(
          padding: const EdgeInsets.fromLTRB(20, 10, 20, 100),
          children: [
            Text('Aplicar', style: Theme.of(context).textTheme.headlineMedium),
            smallGap,
            Text(
              'Consulta tu plan y las labores de tu parcela.',
              style: TextStyle(color: context.agroColors.muted),
            ),
            gap,
            const CropContext(),
            smallGap,
            Surface(
              padding: EdgeInsets.zero,
              child: Column(
                children: [
                  if (state.crop case final parcel?)
                    ExpansionTile(
                      title: const Text('Datos y fechas de mi parcela'),
                      children: [
                        if (parcel['photo_path'] case final String path)
                          SignedPhoto(path, height: 150)
                        else
                          Image.asset(
                            'assets/images/${cropImage(parcel)}',
                            height: 150,
                            fit: BoxFit.cover,
                          ),
                        ListTile(
                          title: Text(
                            'Etapa · ${stageLabels[parcel['stage']] ?? 'Por confirmar'}',
                          ),
                          subtitle: Text(
                            [
                              'Extensión · ${parcel['area_ha'] == null ? 'Por completar' : "${parcel['area_ha']} ha"}',
                              'Densidad · ${planDetails['plants_per_ha'] == null ? 'Por completar' : '${planDetails['plants_per_ha']} plantas/ha'}',
                              'Trasplante · ${dateLabel(planDetails['transplanted_on'])}',
                              'Modalidad · ${switch (planDetails['fertilization_mode']) {
                                'organic' => 'Orgánica',
                                'chemical' => 'Química',
                                _ => 'Por definir',
                              }}',
                              'Última prefloración · ${dateLabel(planDetails['last_preflowering_on'])}',
                            ].join('\n'),
                          ),
                        ),
                        TextButton(
                          onPressed: editPlan,
                          child: const Text('Editar datos y fechas'),
                        ),
                      ],
                    ),
                ],
              ),
            ),
            ResponsiveSections(
              first: [
                const SectionTitle('Plan de fertilización'),
                if (plans.isNotEmpty) ...[
                  for (final plan in plans.take(3)) ...[
                    ActionRow(
                      icon: Icons.assignment_outlined,
                      title:
                          plan == currentPlan ? 'Ver mi plan' : 'Plan anterior',
                      subtitle:
                          '${statusLabels[plan['status']] ?? 'Borrador'} · ${dateLabel(plan['created_at'])}',
                      onTap: () async {
                        await pushPage(
                          context,
                          PlanDetailPage(
                            id: plan['id'] as String,
                            cropId: cropId,
                          ),
                        );
                        reload();
                      },
                    ),
                    gap,
                  ],
                ],
                PrimaryButton(
                  currentPlan == null
                      ? 'Crear mi plan de fertilización'
                      : 'Personalizar mi plan',
                  icon: Icons.eco_outlined,
                  onPressed: editPlan,
                ),
                gap,
                ActionRow(
                  icon: Icons.eco_outlined,
                  title: 'Plan de abonamiento',
                  subtitle: soilCalculationHint(calculation),
                  onTap: () async {
                    await pushPage(
                      context,
                      const ParcelServicePage(ParcelService.calculation),
                    );
                    if (context.mounted) reload();
                  },
                ),
                smallGap,
                PrimaryButton(
                  'Registrar aplicación',
                  icon: Icons.science_outlined,
                  onPressed: () async {
                    await pushPage(
                      context,
                      const ActivityFormPage(initialCategory: 'fertilization'),
                    );
                    reload();
                  },
                ),
              ],
              second: [
                const SectionTitle('Agenda de la parcela'),
                ActionRow(
                  icon: Icons.add_task,
                  title: 'Registrar labor',
                  subtitle: 'Completa, parcial o no realizada',
                  onTap: () async {
                    await pushPage(context, const ActivityFormPage());
                    reload();
                  },
                ),
                smallGap,
                ActionRow(
                  icon: Icons.history,
                  title: 'Ver labores realizadas',
                  onTap: () => pushPage(context, const ActivityHistoryPage()),
                ),
                gap,
                for (final message in agenda['missing'] as List? ?? [])
                  Text(message.toString()),
                if ((agenda['review_count'] as num? ?? 0) > 0)
                  const Text(
                    'Hay labores que requieren revisión individual del agrónomo.',
                  ),
                if (!pending.any(
                  (task) =>
                      task['blocked_reason'] == null &&
                      _limaDay(task['due_at']) ==
                          _limaDay(DateTime.now().toIso8601String()),
                )) ...[
                  const Text('Hoy no tienes labores disponibles.'),
                  if (pending
                          .where(
                            (task) =>
                                _limaDay(task['due_at']).compareTo(
                                  _limaDay(DateTime.now().toIso8601String()),
                                ) >
                                0,
                          )
                          .firstOrNull
                      case final next?)
                    Text('Próxima labor · ${dateLabel(next['due_at'])}'),
                ],
                if (pending.isEmpty)
                  const EmptyState(
                    title: 'Tu agenda está al día',
                    message:
                        'Añade una tarea para recordar tu próxima visita o labor.',
                    icon: Icons.event_available_outlined,
                  ),
                for (final task in pending) ...[
                  Surface(
                    onTap: () async {
                      await pushPage(context, TaskDetailPage(task: task));
                      reload();
                    },
                    child: Row(
                      children: [
                        Container(
                          width: 52,
                          height: 58,
                          decoration: BoxDecoration(
                            color: context.agroColors.green.withValues(
                              alpha: .12,
                            ),
                            borderRadius: BorderRadius.circular(13),
                          ),
                          child: Icon(
                            Icons.calendar_today,
                            color: context.agroColors.accent,
                          ),
                        ),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                stringOf(task['title']),
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                              smallGap,
                              Text(
                                dateLabel(task['due_at']),
                                style: TextStyle(
                                  color: context.agroColors.muted,
                                ),
                              ),
                              if (task['blocked_reason']
                                  case final String reason)
                                Text(reason),
                              smallGap,
                              StatusPill(
                                statusLabels[task['status']] ?? 'Pendiente',
                                orange: task['status'] == 'partial',
                              ),
                              smallGap,
                              Text(
                                task['blocked_reason'] == null
                                    ? 'Comenzar'
                                    : 'Ver detalle',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ],
                          ),
                        ),
                        Icon(
                          Icons.chevron_right,
                          color: context.agroColors.orange,
                        ),
                      ],
                    ),
                  ),
                  gap,
                ],
                OutlinedButton.icon(
                  onPressed: () async {
                    await pushPage(context, const TaskFormPage());
                    reload();
                  },
                  icon: const Icon(Icons.add),
                  label: const Text('Nueva tarea'),
                ),
                gap,
                ActionRow(
                  icon: Icons.question_answer_outlined,
                  title: 'Consultar mi agenda',
                  onTap: () => pushPage(context, const FieldAssistantPage()),
                ),
                smallGap,
                ActionRow(
                  icon: Icons.notifications_outlined,
                  title: 'Avisos de labores',
                  onTap:
                      () => pushPage(context, const TaskReminderSettingsPage()),
                ),
              ],
            ),
          ],
        );
      },
    );
  }
}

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
    title: 'Avisos de labores',
    bottom: PrimaryButton(
      'Guardar preferencias',
      busy: saving,
      onPressed: save,
    ),
    child: Form(
      key: form,
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          SwitchListTile(
            value: enabled,
            title: const Text('Recibir avisos de labores'),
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

class TaskFormPage extends StatefulWidget {
  const TaskFormPage({super.key});
  @override
  State<TaskFormPage> createState() => _TaskFormPageState();
}

class _TaskFormPageState extends State<TaskFormPage> {
  final form = GlobalKey<FormState>();
  final title = TextEditingController();
  final notes = TextEditingController();
  String category = 'observation';
  DateTime due = DateTime.now().add(const Duration(days: 1));
  bool busy = false;
  String? error;
  @override
  void dispose() {
    title.dispose();
    notes.dispose();
    super.dispose();
  }

  Future<void> save() async {
    if (!form.currentState!.validate()) return;
    setState(() {
      busy = true;
      error = null;
    });
    final state = context.read<AppState>();
    try {
      await state.api.post('/crops/${state.selectedCropId}/tasks', {
        'title': title.text.trim(),
        'category': category,
        'due_at': due.toUtc().toIso8601String(),
        'notes': notes.text.trim(),
      });
      await state.refresh();
      if (mounted) {
        showMessage(context, 'Tarea programada.');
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
    title: 'Organiza una nueva tarea',
    bottom: PrimaryButton(
      'Guardar tarea',
      busy: busy,
      orange: true,
      onPressed: save,
    ),
    child: Form(
      key: form,
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          const CropContext(),
          gap,
          formField(
            '¿Qué quieres hacer?',
            title,
            required: true,
            hint: 'Ej. Revisar las hojas del sector norte',
          ),
          DropdownButtonFormField<String>(
            isExpanded: true,
            initialValue: category,
            decoration: const InputDecoration(labelText: 'Tipo de labor'),
            items:
                categoryLabels.entries
                    .map(
                      (entry) => DropdownMenuItem(
                        value: entry.key,
                        child: Text(entry.value),
                      ),
                    )
                    .toList(),
            onChanged: (value) => category = value ?? 'observation',
          ),
          gap,
          OutlinedButton.icon(
            onPressed: () async {
              final value = await showDatePicker(
                context: context,
                initialDate: due,
                firstDate: DateTime.now().subtract(const Duration(days: 365)),
                lastDate: DateTime.now().add(const Duration(days: 1095)),
              );
              if (value != null && mounted) setState(() => due = value);
            },
            icon: const Icon(Icons.event),
            label: Text(dateLabel(due.toIso8601String())),
          ),
          gap,
          formField('Notas (opcional)', notes, maxLines: 4),
          if (error != null) ErrorPanel(error!),
        ],
      ),
    ),
  );
}

class TaskDetailPage extends StatelessWidget {
  const TaskDetailPage({super.key, required this.task});
  final Json task;
  @override
  Widget build(BuildContext context) => AgroPage(
    title: stringOf(task['title']),
    child: ListView(
      padding: const EdgeInsets.all(20),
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
        Text(
          'Cuando termines, registra qué hiciste y si quedó algo pendiente.',
          style: TextStyle(color: context.agroColors.muted),
        ),
        gap,
        if (task['blocked_reason'] case final String reason) ErrorPanel(reason),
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
        PrimaryButton(
          'Registrar resultado',
          orange: true,
          onPressed:
              task['blocked_reason'] != null ||
                      ['completed', 'skipped'].contains(task['status'])
                  ? null
                  : () => pushPage(context, ActivityFormPage(task: task)),
        ),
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
  const PlanFormPage({super.key, this.plan, this.template});
  final Json? plan;
  final Json? template;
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
  String ageUnit = 'months';
  String stage = 'unknown';
  String? stageQuestionnaireId;
  int page = 0;
  String? modality;
  String? experience;
  late Future<dynamic> applications;
  late final Json crop;
  String? soilPath;
  String? filename;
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
      soilPath = base['soil_analysis_path'] as String?;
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

  Future<void> pickAnalysis() async {
    final state = context.read<AppState>();
    try {
      final result = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: ['pdf', 'jpg', 'jpeg', 'png', 'webp'],
        withData: true,
      );
      if (result == null || result.files.isEmpty) return;
      final file = result.files.first;
      if (file.size > 10 * 1024 * 1024) {
        throw Exception('El archivo no puede superar 10 MB.');
      }
      if (file.bytes == null) throw Exception('No se pudo leer este archivo.');
      if (mounted) setState(() => busy = true);
      final upload = await state.api.upload(
        file.bytes!,
        file.name,
        cropId: crop['id'] as String,
      );
      if (mounted) {
        setState(() {
          soilPath = upload['path'] as String;
          filename = file.name;
          error = null;
        });
      }
    } catch (failure) {
      if (mounted) setState(() => error = errorMessage(failure));
    } finally {
      if (mounted) setState(() => busy = false);
    }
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
        page = 1;
        error = 'Escribe un rendimiento objetivo positivo en qq/ha.';
      });
      return;
    }
    for (final field in [age, density]) {
      if (field.text.trim().isNotEmpty &&
          (int.tryParse(field.text.trim()) ?? -1) <
              (field == density ? 1 : 0)) {
        setState(() {
          page = field == age ? 0 : 1;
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
      if (soilPath != null) 'soil_analysis_path': soilPath,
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
      final plan = asJson(result['plan']);
      await state.refresh();
      if (mounted) {
        Navigator.of(context).pushReplacement(
          MaterialPageRoute<void>(
            builder:
                (_) =>
                    result['calculation_status'] == 'calculated'
                        ? const ParcelServicePage(ParcelService.calculation)
                        : PlanDetailPage(
                          id: plan['id'] as String,
                          cropId: cropId,
                        ),
          ),
        );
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

  @override
  Widget build(BuildContext context) => AgroPage(
    title:
        widget.plan == null && widget.template == null
            ? 'Crea tu plan de fertilización'
            : 'Personaliza tu plan',
    subtitle: 'Paso ${page + 1} de 3',
    bottom: PrimaryButton(
      page == 2 ? 'Guardar configuración' : 'Continuar',
      orange: true,
      busy: busy,
      onPressed: () {
        if (page == 2) {
          save();
        } else {
          setState(() {
            page++;
            error = null;
          });
        }
      },
    ),
    child: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const CropContext(),
        gap,
        if (page > 0)
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              icon: const Icon(Icons.arrow_back),
              label: const Text('Paso anterior'),
              onPressed:
                  busy
                      ? null
                      : () => setState(() {
                        page--;
                        error = null;
                      }),
            ),
          ),
        if (page == 0) ...[
          const SectionTitle('Datos del cafetal'),
          formField('Variedad de café', variety),
          Text(
            'Ubicación · ${stringOf(crop['location_label'], 'Por completar')}',
          ),
          formField(
            'Extensión de la parcela (ha)',
            area,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
          ),
          formField(
            'Edad del cafetal',
            age,
            keyboardType: TextInputType.number,
          ),
          DropdownButtonFormField<String>(
            initialValue: ageUnit,
            decoration: const InputDecoration(labelText: 'Unidad de edad'),
            items: const [
              DropdownMenuItem(value: 'months', child: Text('Meses')),
              DropdownMenuItem(value: 'years', child: Text('Años')),
            ],
            onChanged: (value) => setState(() => ageUnit = value ?? 'months'),
          ),
          gap,
          formField('Topografía o pendiente', terrain),
          DropdownButtonFormField<String>(
            key: ValueKey(stage),
            initialValue: stage,
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'Etapa actual'),
            items: [
              for (final item in stageLabels.entries)
                DropdownMenuItem(value: item.key, child: Text(item.value)),
            ],
            onChanged:
                (value) => setState(() {
                  stage = value ?? 'unknown';
                  stageQuestionnaireId = null;
                }),
          ),
          TextButton(
            onPressed: checkStage,
            child: const Text('Ayúdame a reconocer la etapa'),
          ),
          formField(
            '¿Qué señales de la etapa observas?',
            stageNotes,
            maxLines: 3,
          ),
        ],
        if (page == 1) ...[
          const SectionTitle('Fertilización y fechas'),
          formField(
            'Densidad (plantas por hectárea)',
            density,
            keyboardType: TextInputType.number,
          ),
          formField(
            'Meta por campaña (qq/ha)',
            targetYield,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
          ),
          const Text('Un quintal equivale a 46 kg de café pergamino seco.'),
          planDate('Fecha de trasplante', transplant),
          if (stage != 'nursery')
            planDate('Fecha de la última prefloración', preflower),
          DropdownButtonFormField<String>(
            initialValue: modality,
            isExpanded: true,
            decoration: const InputDecoration(
              labelText: 'Modalidad de fertilización',
            ),
            items: const [
              DropdownMenuItem(value: 'organic', child: Text('Orgánica')),
              DropdownMenuItem(value: 'chemical', child: Text('Química')),
            ],
            onChanged: (value) => setState(() => modality = value),
          ),
          gap,
          DropdownButtonFormField<String>(
            initialValue: experience,
            isExpanded: true,
            decoration: const InputDecoration(
              labelText: 'Aplicaciones anteriores',
            ),
            items: const [
              DropdownMenuItem(
                value: 'none',
                child: Text('Aún no he aplicado'),
              ),
              DropdownMenuItem(
                value: 'previous',
                child: Text('Continuar fertilización'),
              ),
            ],
            onChanged: (value) => setState(() => experience = value),
          ),
          if (experience == 'previous') ...[
            FutureBuilder(
              future: applications,
              builder:
                  (context, snapshot) => Column(
                    children: [
                      for (final item in asList(
                        snapshot.data,
                      ).where((row) => row['category'] == 'fertilization'))
                        ListTile(
                          title: Text(stringOf(item['title'])),
                          subtitle: Text(
                            '${dateLabel(item['performed_at'])} · ${asJson(item['details'])['quantity'] ?? 'Cantidad desconocida'} ${asJson(item['details'])['unit'] ?? ''}',
                          ),
                        ),
                    ],
                  ),
            ),
            TextButton(
              onPressed: () async {
                await pushPage(
                  context,
                  ActivityFormPage(
                    draft: {'crop_id': crop['id'], 'category': 'fertilization'},
                  ),
                );
                if (mounted) {
                  setState(
                    () =>
                        applications = context.read<AppState>().downloaded(
                          '/crops/${crop['id']}/activities',
                          offlineDefault: <dynamic>[],
                        ),
                  );
                }
              },
              child: const Text('Añadir una aplicación anterior'),
            ),
          ],
          TextFormField(
            controller: lastApplication,
            readOnly: true,
            decoration: const InputDecoration(
              labelText: 'Fecha de la última aplicación (opcional)',
              suffixIcon: Icon(Icons.calendar_today_outlined),
            ),
            onTap: () async {
              final date = await showDatePicker(
                context: context,
                initialDate:
                    DateTime.tryParse(lastApplication.text) ?? DateTime.now(),
                firstDate: DateTime(2000),
                lastDate: DateTime.now(),
              );
              if (date != null && mounted) {
                setState(
                  () =>
                      lastApplication.text = date.toIso8601String().substring(
                        0,
                        10,
                      ),
                );
              }
            },
          ),
          gap,
        ],
        if (page == 2) ...[
          const SectionTitle('Confirmar configuración'),
          Text(
            '${stageLabels[stage]} · ${area.text.isEmpty ? 'Extensión por completar' : '${area.text} ha'}',
          ),
          formField('¿Qué deseas revisar?', objective, maxLines: 3),
          const SectionTitle('Adjunto para la revisión del borrador'),
          ActionRow(
            icon: Icons.upload_file_outlined,
            title: soilPath == null ? 'Adjuntar informe' : 'Archivo adjunto',
            subtitle:
                filename ??
                (soilPath == null
                    ? 'PDF o imagen · máximo 10 MB'
                    : 'Guardado con acceso restringido'),
            onTap: busy ? null : pickAnalysis,
          ),
          gap,
          formField('Notas adicionales', notes, maxLines: 4),
          const Surface(
            child: Text(
              'Los resultados que se usan para calcular el plan se validan en Análisis de suelo. Puedes consultar el estado en Plan de abonamiento.',
            ),
          ),
        ],
        if (error != null) ...[gap, ErrorPanel(error!)],
      ],
    ),
  );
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
              padding: EdgeInsets.all(20),
              child: Text(
                'El equipo técnico todavía no ha publicado preguntas para confirmar la etapa. Puedes seleccionar la etapa que conoces o dejarla por confirmar.',
              ),
            ),
          );
        }
        return ListView(
          padding: const EdgeInsets.all(20),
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
            padding: const EdgeInsets.all(20),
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
                        'chemical' => 'Química',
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
                        details.entries
                            .where(
                              (entry) =>
                                  entry.value != null && entry.value != '',
                            )
                            .map(
                              (entry) => Padding(
                                padding: const EdgeInsets.only(bottom: 12),
                                child: Text(
                                  '${{'last_application': 'Última aplicación', 'objective': 'Objetivo', 'goal': 'Objetivo', 'stage': 'Etapa', 'area_ha': 'Superficie (ha)', 'instructions': 'Indicaciones', 'recommendations': 'Recomendaciones'}[entry.key] ?? entry.key}: ${entry.value is List ? (entry.value as List).join('\n') : entry.value}',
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
                PrimaryButton(
                  'Solicitar revisión',
                  orange: true,
                  onPressed: () async {
                    try {
                      await api.post('/plans/$id/request-review');
                      if (context.mounted) {
                        showMessage(context, 'Plan enviado a revisión.');
                        reload();
                      }
                    } catch (failure) {
                      if (context.mounted) {
                        showMessage(context, errorMessage(failure));
                      }
                    }
                  },
                ),
                gap,
                OutlinedButton(
                  onPressed: () async {
                    await pushPage(context, PlanFormPage(plan: plan));
                    reload();
                  },
                  child: const Text('Editar borrador'),
                ),
              ] else
                const Surface(
                  child: Text(
                    'La revisión está pendiente. Consulta este espacio para ver la respuesta del agrónomo.',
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
    bottom: PrimaryButton(
      'Registrar lo realizado',
      orange: true,
      onPressed:
          () => pushPage(
            context,
            const ActivityFormPage(initialCategory: 'fertilization'),
          ),
    ),
    child: ListView(
      padding: const EdgeInsets.all(20),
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
          'Esta lista sólo te ayuda a prepararte. La labor se registra cuando confirmas qué realizaste.',
          style: TextStyle(color: context.agroColors.muted),
        ),
      ],
    ),
  );
}

class ActivityFormPage extends StatefulWidget {
  const ActivityFormPage({
    super.key,
    this.task,
    this.initialCategory,
    this.draft,
  });
  final Json? task;
  final String? initialCategory;
  final Json? draft;
  @override
  State<ActivityFormPage> createState() => _ActivityFormPageState();
}

class _ActivityFormPageState extends State<ActivityFormPage> {
  final recordId = const Uuid().v4();
  final form = GlobalKey<FormState>();
  late final TextEditingController title;
  final notes = TextEditingController();
  final product = TextEditingController();
  final quantity = TextEditingController();
  final expense = TextEditingController();
  final campaign = TextEditingController();
  final plantsTreated = TextEditingController();
  final hectaresTreated = TextEditingController();
  bool incompleteDetails = false;
  String unit = 'kg';
  late String category;
  String status = 'completed';
  DateTime performed = DateTime.now();
  bool busy = false;
  String? error;
  late final String cropId;
  late final String stageAtEntry;
  late final Future<dynamic> planVersions;
  String? planVersion;
  @override
  void initState() {
    super.initState();
    final state = context.read<AppState>();
    cropId = stringOf(
      widget.draft?['crop_id'] ??
          widget.task?['crop_id'] ??
          state.selectedCropId,
    );
    stageAtEntry = stringOf(
      state.crops.where((crop) => crop['id'] == cropId).firstOrNull?['stage'],
      'unknown',
    );
    planVersions = state.api
        .get('/crops/$cropId/plan-versions')
        .catchError((_) => <dynamic>[]);
    title = TextEditingController(
      text: stringOf(widget.task?['title'] ?? widget.draft?['title']),
    );
    status = stringOf(widget.draft?['status'], 'completed');
    performed =
        DateTime.tryParse(stringOf(widget.draft?['performed_at']))?.toLocal() ??
        DateTime.now();
    category = stringOf(
      widget.task?['category'],
      stringOf(
        widget.draft?['category'],
        widget.initialCategory ?? 'observation',
      ),
    );
  }

  @override
  void dispose() {
    for (final field in [
      title,
      notes,
      product,
      quantity,
      expense,
      campaign,
      plantsTreated,
      hectaresTreated,
    ]) {
      field.dispose();
    }
    super.dispose();
  }

  Future<void> save() async {
    if (busy || !form.currentState!.validate()) return;
    setState(() {
      busy = true;
      error = null;
    });
    final state = context.read<AppState>();
    try {
      final completedSteps =
          widget.task == null
              ? <String>[]
              : state.prefs.getStringList(
                    'agrocic.task_steps.${state.userId}.${widget.task!['id']}',
                  ) ??
                  [];
      final body = <String, dynamic>{
        'id': recordId,
        if (widget.task != null) 'task_id': widget.task!['id'],
        'category': category,
        'title': title.text.trim(),
        'performed_at': performed.toUtc().toIso8601String(),
        'status': status,
        'notes': notes.text.trim(),
        'details': {
          if (completedSteps.isNotEmpty && status != 'skipped')
            'completed_steps': completedSteps.map(int.parse).toList()..sort(),
          if (widget.draft?['library_entry_id'] != null)
            'library_entry_id': widget.draft!['library_entry_id'],
          if (category == 'fertilization') 'stage': stageAtEntry,
          if (category == 'fertilization' && planVersion != null)
            'plan_version_id': planVersion,
          if (expense.text.trim().isNotEmpty && campaign.text.trim().isNotEmpty)
            'campaign': campaign.text.trim(),
          if (category == 'fertilization' && status != 'skipped')
            'product': product.text.trim().isEmpty ? null : product.text.trim(),
          if (category == 'fertilization' && status != 'skipped')
            'quantity': double.tryParse(quantity.text.replaceAll(',', '.')),
          if (category == 'fertilization' && status != 'skipped') ...{
            'unit': unit == 'unknown' ? null : unit,
            'capture_incomplete': incompleteDetails,
            'plants_treated': int.tryParse(plantsTreated.text.trim()),
            'hectares_treated': double.tryParse(
              hectaresTreated.text.replaceAll(',', '.'),
            ),
          },
          if (expense.text.trim().isNotEmpty)
            'expense': double.parse(expense.text.replaceAll(',', '.')),
          if (expense.text.trim().isNotEmpty) 'currency': 'PEN',
        },
      };
      final result = await state.queue.save(
        path: '/crops/$cropId/activities',
        cropId: cropId,
        body: body,
      );
      if (widget.task?['id'] case final String id) {
        final actor = state.userId;
        if (actor != null) {
          await TaskReminders.instance.cancel(actor, taskId: id);
        }
      }
      if (!result.queued) await state.refresh();
      if (mounted) {
        Navigator.of(context).pushReplacement(
          MaterialPageRoute<void>(
            builder: (_) => RecordSavedPage(record: result),
          ),
        );
      }
    } catch (failure) {
      if (mounted) setState(() => error = errorMessage(failure));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => AgroPage(
    title:
        category == 'fertilization'
            ? 'Registrar aplicación'
            : 'Registrar labor',
    bottom: PrimaryButton(
      'Guardar registro',
      orange: true,
      busy: busy,
      onPressed: save,
    ),
    child: Form(
      key: form,
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          CropContext(
            crop:
                context
                    .read<AppState>()
                    .crops
                    .where((crop) => crop['id'] == cropId)
                    .firstOrNull,
          ),
          gap,
          formField('Nombre de la labor', title, required: true),
          DropdownButtonFormField<String>(
            isExpanded: true,
            initialValue: category,
            decoration: const InputDecoration(labelText: 'Tipo de labor'),
            items:
                categoryLabels.entries
                    .map(
                      (entry) => DropdownMenuItem(
                        value: entry.key,
                        child: Text(entry.value),
                      ),
                    )
                    .toList(),
            onChanged:
                widget.task == null
                    ? (value) =>
                        setState(() => category = value ?? 'observation')
                    : null,
          ),
          gap,
          const Text(
            '¿Cómo quedó la labor?',
            style: TextStyle(fontWeight: FontWeight.w600),
          ),
          smallGap,
          Column(
            children: [
              for (final entry
                  in {
                    'completed': 'Completa',
                    'partial': 'Parcial',
                    'skipped': 'No realizada',
                  }.entries)
                Padding(
                  padding: const EdgeInsets.only(bottom: 6),
                  child: Surface(
                    color:
                        status == entry.key
                            ? context.agroColors.fieldHighlight
                            : null,
                    padding: EdgeInsets.zero,
                    child: Semantics(
                      selected: status == entry.key,
                      child: ListTile(
                        leading: Icon(
                          status == entry.key
                              ? Icons.check_circle
                              : Icons.radio_button_off,
                          color: context.agroColors.accent,
                        ),
                        title: Text(entry.value),
                        onTap: () => setState(() => status = entry.key),
                      ),
                    ),
                  ),
                ),
            ],
          ),
          gap,
          OutlinedButton.icon(
            onPressed: () async {
              final value = await showDatePicker(
                context: context,
                initialDate: performed,
                firstDate: DateTime(2000),
                lastDate: DateTime.now(),
              );
              if (value != null && mounted) setState(() => performed = value);
            },
            icon: const Icon(Icons.calendar_today_outlined),
            label: Text(dateLabel(performed.toIso8601String())),
          ),
          gap,
          formField(
            status == 'partial'
                ? '¿Qué quedó pendiente?'
                : status == 'skipped'
                ? '¿Por qué no se realizó?'
                : 'Notas de la labor',
            notes,
            maxLines: 4,
            required: status != 'completed',
          ),
          if (category == 'fertilization' && status != 'skipped') ...[
            const SectionTitle('Producto y cantidad aplicada'),
            CheckboxListTile(
              value: incompleteDetails,
              title: const Text('Hay datos que aún desconozco'),
              onChanged:
                  (value) => setState(() {
                    incompleteDetails = value ?? false;
                    if (!incompleteDetails && unit == 'unknown') unit = 'kg';
                  }),
            ),
            formField(
              'Producto utilizado',
              product,
              required: !incompleteDetails,
            ),
            Row(
              children: [
                Expanded(
                  flex: 2,
                  child: formField(
                    'Cantidad real',
                    quantity,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    validator:
                        (value) =>
                            incompleteDetails && (value?.trim().isEmpty ?? true)
                                ? null
                                : validAmount(value, allowZero: false),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: 16),
                    child: DropdownButtonFormField<String>(
                      isExpanded: true,
                      initialValue: unit,
                      decoration: const InputDecoration(labelText: 'Unidad'),
                      items:
                          [
                                'kg',
                                'g',
                                'L',
                                'mL',
                                'g/planta',
                                if (incompleteDetails) 'unknown',
                              ]
                              .map(
                                (item) => DropdownMenuItem(
                                  value: item,
                                  child: Text(
                                    item == 'unknown' ? 'Desconocida' : item,
                                  ),
                                ),
                              )
                              .toList(),
                      onChanged:
                          (value) => setState(() => unit = value ?? 'kg'),
                    ),
                  ),
                ),
              ],
            ),
            formField(
              'Plantas tratadas (opcional)',
              plantsTreated,
              keyboardType: TextInputType.number,
              validator:
                  (value) =>
                      value!.trim().isEmpty ||
                              (int.tryParse(value.trim()) ?? 0) > 0
                          ? null
                          : 'Escribe un número entero positivo.',
            ),
            formField(
              'Superficie tratada en hectáreas (opcional)',
              hectaresTreated,
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
              ),
              validator:
                  (value) =>
                      value!.trim().isEmpty
                          ? null
                          : validAmount(value, allowZero: false),
            ),
            gap,
          ],
          if (category == 'fertilization')
            FutureBuilder<dynamic>(
              future: planVersions,
              builder: (context, snapshot) {
                final versions = asList(snapshot.data);
                if (versions.isEmpty) return const SizedBox.shrink();
                return DropdownButtonFormField<String>(
                  isExpanded: true,
                  initialValue: planVersion,
                  decoration: const InputDecoration(
                    labelText: 'Versión del plan (opcional)',
                  ),
                  items: [
                    const DropdownMenuItem(
                      value: '',
                      child: Text('Sin plan vinculado'),
                    ),
                    for (final version in versions)
                      DropdownMenuItem(
                        value: version['revision'].toString(),
                        child: Text(
                          'Revisión ${version['revision']} · ${dateLabel(version['recorded_at'])}',
                        ),
                      ),
                  ],
                  onChanged:
                      (value) => setState(
                        () =>
                            planVersion =
                                value?.isNotEmpty == true ? value : null,
                      ),
                );
              },
            ),
          formField(
            'Gasto registrado (PEN, opcional)',
            expense,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            validator:
                (value) =>
                    value == null || value.trim().isEmpty
                        ? null
                        : validAmount(value),
          ),
          formField('Campaña del gasto (opcional)', campaign),
          if (error != null) ErrorPanel(error!),
        ],
      ),
    ),
  );
}

String? validAmount(String? value, {bool allowZero = true}) {
  final amount = double.tryParse((value ?? '').trim().replaceAll(',', '.'));
  return amount != null &&
          amount.isFinite &&
          (allowZero ? amount >= 0 : amount > 0)
      ? null
      : 'Importe no válido.';
}

class ActivityHistoryPage extends StatefulWidget {
  const ActivityHistoryPage({super.key});

  @override
  State<ActivityHistoryPage> createState() => _ActivityHistoryPageState();
}

class _ActivityHistoryPageState extends State<ActivityHistoryPage> {
  String filter = 'all';

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final cropId = state.selectedCropId;
    if (cropId == null) return const SizedBox.shrink();
    return AgroPage(
      title: 'Historial de labores',
      actions: [
        IconButton(
          tooltip: 'Exportar CSV',
          icon: const Icon(Icons.ios_share),
          onPressed: () async {
            try {
              final csv = await state.api.exportCsv(cropId);
              if (!context.mounted) return;
              await SharePlus.instance.share(
                ShareParams(
                  sharePositionOrigin: Rect.fromLTWH(
                    0,
                    0,
                    MediaQuery.sizeOf(context).width,
                    80,
                  ),
                  files: [
                    XFile.fromData(
                      Uint8List.fromList(utf8.encode(csv)),
                      mimeType: 'text/csv',
                      name: 'agrocic-historial.csv',
                    ),
                  ],
                  fileNameOverrides: ['agrocic-historial.csv'],
                  subject: 'Historial AgroCIC',
                ),
              );
            } catch (failure) {
              if (context.mounted) showMessage(context, errorMessage(failure));
            }
          },
        ),
      ],
      child: RemoteBody(
        key: ValueKey((cropId, state.recordsRevision)),
        load: () => state.api.get('/crops/$cropId/activities'),
        builder: (data, reload) {
          final items = asList(data).where(
            (item) => switch (filter) {
              'applications' => item['category'] == 'fertilization',
              'others' => item['category'] != 'fertilization',
              _ => true,
            },
          );
          return ListView(
            padding: const EdgeInsets.all(20),
            children: [
              const CropContext(),
              gap,
              if (state.queue.items.any(
                (item) => item['crop_id'] == cropId,
              )) ...[
                Surface(
                  color: context.agroColors.softOrange,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${state.queue.items.where((item) => item['crop_id'] == cropId).length} registro(s) pendiente(s)',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      const Text('Guardados en este dispositivo'),
                      smallGap,
                      OutlinedButton(
                        onPressed: state.queue.busy ? null : () => state.sync(),
                        child: const Text('Intentar sincronizar'),
                      ),
                    ],
                  ),
                ),
                gap,
              ],
              Wrap(
                spacing: 8,
                children: [
                  for (final entry
                      in {
                        'all': 'Todas',
                        'applications': 'Aplicaciones',
                        'others': 'Otras',
                      }.entries)
                    ChoiceChip(
                      label: Text(entry.value),
                      selected: filter == entry.key,
                      onSelected: (_) => setState(() => filter = entry.key),
                    ),
                ],
              ),
              gap,
              if (items.isEmpty)
                const EmptyState(
                  title: 'La historia empieza contigo',
                  message:
                      'Cuando registres una labor, podrás consultarla aquí.',
                  icon: Icons.history,
                ),
              for (final item in items) ...[
                Surface(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              stringOf(item['title']),
                              style: Theme.of(context).textTheme.titleMedium,
                            ),
                          ),
                          StatusPill(
                            statusLabels[item['status']] ?? 'Registrada',
                            orange: item['status'] == 'partial',
                          ),
                        ],
                      ),
                      smallGap,
                      Text(
                        '${categoryLabels[item['category']] ?? 'Labor'} · ${dateLabel(item['performed_at'])}',
                        style: TextStyle(color: context.agroColors.muted),
                      ),
                      if (stringOf(item['notes']).isNotEmpty) ...[
                        gap,
                        Text(item['notes'] as String),
                      ],
                      if (asJson(item['details'])['product'] != null) ...[
                        gap,
                        Text(
                          'Producto: ${asJson(item['details'])['product']} · ${asJson(item['details'])['quantity'] ?? ''} ${asJson(item['details'])['unit'] ?? ''}',
                          style: TextStyle(color: context.agroColors.muted),
                        ),
                      ],
                      if (asJson(item['details'])['expense'] != null)
                        Text(
                          'Gasto: ${asJson(item['details'])['expense']} ${asJson(item['details'])['currency']}',
                        ),
                    ],
                  ),
                ),
                gap,
              ],
            ],
          );
        },
      ),
    );
  }
}

class PrivateDocumentPage extends StatelessWidget {
  const PrivateDocumentPage({super.key, required this.path});
  final String path;
  @override
  Widget build(BuildContext context) => AgroPage(
    title: 'Documento del cultivo',
    child: ListView(
      padding: const EdgeInsets.all(20),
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
