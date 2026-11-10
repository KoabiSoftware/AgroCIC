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
import '../widgets/ui.dart';
import 'reports.dart';

class WorkTab extends StatelessWidget {
  const WorkTab({super.key});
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
    return RemoteBody(
      key: ValueKey(cropId),
      load:
          () => Future.wait([
            state.api.get('/crops/$cropId/tasks'),
            state.api.get('/crops/$cropId/plans'),
          ]),
      builder: (data, reload) {
        final tasks = asList((data as List)[0]);
        final plans = asList(data[1]);
        final pending =
            tasks
                .where(
                  (task) =>
                      task['status'] == 'pending' ||
                      task['status'] == 'partial',
                )
                .toList();
        return ListView(
          padding: const EdgeInsets.fromLTRB(20, 10, 20, 100),
          children: [
            Text(
              'Tus próximas labores',
              style: Theme.of(context).textTheme.headlineMedium,
            ),
            smallGap,
            const Text(
              'Planifica con tiempo y registra lo que realizaste.',
              style: TextStyle(color: AgroColors.muted),
            ),
            gap,
            const CropContext(),
            const SectionTitle('Agenda'),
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
                        color: AgroColors.lime.withValues(alpha: .12),
                        borderRadius: BorderRadius.circular(13),
                      ),
                      child: const Icon(
                        Icons.calendar_today,
                        color: AgroColors.lime,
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
                            style: const TextStyle(color: AgroColors.muted),
                          ),
                          smallGap,
                          StatusPill(
                            statusLabels[task['status']] ?? 'Pendiente',
                            orange: task['status'] == 'partial',
                          ),
                        ],
                      ),
                    ),
                    const Icon(Icons.chevron_right, color: AgroColors.orange),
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
            const SectionTitle('Fertilización'),
            if (plans.isEmpty)
              ActionRow(
                icon: Icons.eco_outlined,
                title: 'Prepara tu plan',
                subtitle: 'Añade contexto y solicita una revisión',
                onTap: () async {
                  await pushPage(context, const PlanFormPage());
                  reload();
                },
              )
            else ...[
              for (final plan in plans.take(3)) ...[
                ActionRow(
                  icon: Icons.assignment_outlined,
                  title: 'Plan de fertilización',
                  subtitle:
                      '${statusLabels[plan['status']] ?? 'Borrador'} · ${dateLabel(plan['created_at'])}',
                  onTap: () async {
                    await pushPage(
                      context,
                      PlanDetailPage(id: plan['id'] as String, cropId: cropId),
                    );
                    reload();
                  },
                ),
                gap,
              ],
              TextButton(
                onPressed: () async {
                  await pushPage(context, const PlanFormPage());
                  reload();
                },
                child: const Text('Preparar otro plan'),
              ),
            ],
            const SectionTitle('Lo que realizaste'),
            ActionRow(
              icon: Icons.add_task,
              title: 'Registrar una labor',
              subtitle: 'Completa, parcial o no realizada',
              onTap: () async {
                await pushPage(context, const ActivityFormPage());
                reload();
              },
            ),
            gap,
            ActionRow(
              icon: Icons.history,
              title: 'Historial de labores',
              subtitle: 'Consulta y exporta tus registros',
              onTap: () => pushPage(context, const ActivityHistoryPage()),
            ),
          ],
        );
      },
    );
  }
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
                  style: const TextStyle(color: AgroColors.muted),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 24),
        const Text(
          'Cuando termines, registra qué hiciste y si quedó algo pendiente.',
          style: TextStyle(color: AgroColors.muted),
        ),
        gap,
        PrimaryButton(
          'Registrar lo realizado',
          orange: true,
          onPressed: () => pushPage(context, ActivityFormPage(task: task)),
        ),
      ],
    ),
  );
}

class PlanFormPage extends StatefulWidget {
  const PlanFormPage({super.key, this.plan});
  final Json? plan;
  @override
  State<PlanFormPage> createState() => _PlanFormPageState();
}

class _PlanFormPageState extends State<PlanFormPage> {
  final notes = TextEditingController();
  final lastApplication = TextEditingController();
  final objective = TextEditingController();
  String? soilPath;
  String? filename;
  String? error;
  bool busy = false;
  @override
  void initState() {
    super.initState();
    if (widget.plan != null) {
      notes.text = stringOf(widget.plan!['notes']);
      soilPath = widget.plan!['soil_analysis_path'] as String?;
      final details = asJson(widget.plan!['details']);
      final previousDate = DateTime.tryParse(
        stringOf(details['last_application']),
      );
      lastApplication.text =
          previousDate?.toIso8601String().substring(0, 10) ?? '';
      objective.text = stringOf(details['goal'] ?? details['objective']);
    }
  }

  @override
  void dispose() {
    notes.dispose();
    lastApplication.dispose();
    objective.dispose();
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
        cropId: state.selectedCropId,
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
    setState(() {
      busy = true;
      error = null;
    });
    final state = context.read<AppState>();
    final cropId = state.selectedCropId!;
    final body = <String, dynamic>{
      'notes': notes.text.trim(),
      if (soilPath != null) 'soil_analysis_path': soilPath,
      'details': {
        ...asJson(widget.plan?['details']),
        'last_application':
            lastApplication.text.trim().isEmpty
                ? null
                : lastApplication.text.trim(),
        'goal': objective.text.trim(),
        'stage': state.crop?['stage'] ?? 'unknown',
        'area_ha': state.crop?['area_ha'],
      },
    };
    try {
      final plan = asJson(
        widget.plan == null
            ? await state.api.post('/crops/$cropId/plans', body)
            : await state.api.patch('/plans/${widget.plan!['id']}', body),
      );
      await state.refresh();
      if (mounted) {
        Navigator.of(context).pushReplacement(
          MaterialPageRoute<void>(
            builder:
                (_) => PlanDetailPage(id: plan['id'] as String, cropId: cropId),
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
    title: 'Prepara tu plan',
    subtitle: 'Reúne la información para una revisión agronómica.',
    bottom: PrimaryButton(
      'Guardar borrador',
      orange: true,
      busy: busy,
      onPressed: save,
    ),
    child: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const CropContext(),
        gap,
        Surface(
          child: Text(
            'Etapa: ${stageLabels[context.watch<AppState>().crop?['stage']] ?? 'Por confirmar'}\nSuperficie: ${context.watch<AppState>().crop?['area_ha'] ?? 'Por completar'} ha',
          ),
        ),
        const SectionTitle('Contexto del cultivo'),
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
        formField('¿Qué deseas revisar?', objective, maxLines: 3),
        const SectionTitle('Análisis de suelo'),
        ActionRow(
          icon: Icons.upload_file_outlined,
          title: soilPath == null ? 'Adjuntar análisis' : 'Archivo adjunto',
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
            'La aplicación no inventa dosis. El plan debe revisarse con la información de tu cultivo antes de aplicar insumos.',
          ),
        ),
        if (error != null) ...[gap, ErrorPanel(error!)],
      ],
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
          return ListView(
            padding: const EdgeInsets.all(20),
            children: [
              const CropContext(),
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
                      style: const TextStyle(color: AgroColors.muted),
                    ),
                    if (stringOf(plan['notes']).isNotEmpty) ...[
                      gap,
                      Text(plan['notes'] as String),
                    ],
                    if (stringOf(plan['review_notes']).isNotEmpty) ...[
                      gap,
                      const Text(
                        'Respuesta del agrónomo',
                        style: TextStyle(
                          color: AgroColors.lime,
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
        const Text(
          'Esta lista sólo te ayuda a prepararte. La labor se registra cuando confirmas qué realizaste.',
          style: TextStyle(color: AgroColors.muted),
        ),
      ],
    ),
  );
}

class ActivityFormPage extends StatefulWidget {
  const ActivityFormPage({super.key, this.task, this.initialCategory});
  final Json? task;
  final String? initialCategory;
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
  String unit = 'kg';
  late String category;
  String status = 'completed';
  DateTime performed = DateTime.now();
  bool busy = false;
  String? error;
  late final String cropId;
  @override
  void initState() {
    super.initState();
    cropId = context.read<AppState>().selectedCropId!;
    title = TextEditingController(text: stringOf(widget.task?['title']));
    category = stringOf(
      widget.task?['category'],
      widget.initialCategory ?? 'observation',
    );
  }

  @override
  void dispose() {
    for (final field in [title, notes, product, quantity]) {
      field.dispose();
    }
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
      final body = <String, dynamic>{
        'id': recordId,
        if (widget.task != null) 'task_id': widget.task!['id'],
        'category': category,
        'title': title.text.trim(),
        'performed_at': performed.toUtc().toIso8601String(),
        'status': status,
        'notes': notes.text.trim(),
        'details': {
          if (product.text.trim().isNotEmpty) 'product': product.text.trim(),
          if (quantity.text.trim().isNotEmpty)
            'quantity': double.parse(quantity.text.replaceAll(',', '.')),
          if (quantity.text.trim().isNotEmpty) 'unit': unit,
        },
      };
      final result = await state.queue.save(
        path: '/crops/$cropId/activities',
        cropId: cropId,
        body: body,
      );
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
    title: 'Registra lo que realizaste',
    bottom: PrimaryButton(
      'Guardar labor',
      orange: true,
      busy: busy,
      onPressed: save,
    ),
    child: Form(
      key: form,
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          const CropContext(),
          gap,
          formField('Nombre de la labor', title, required: true),
          DropdownButtonFormField<String>(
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
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children:
                {
                      'completed': 'Completa',
                      'partial': 'Parcial',
                      'skipped': 'No realizada',
                    }.entries
                    .map(
                      (entry) => ChoiceChip(
                        label: Text(entry.value),
                        selected: status == entry.key,
                        onSelected: (_) => setState(() => status = entry.key),
                      ),
                    )
                    .toList(),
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
            formField('Producto utilizado (opcional)', product),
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
                            value != null &&
                                    value.trim().isNotEmpty &&
                                    (double.tryParse(
                                              value.replaceAll(',', '.'),
                                            ) ??
                                            -1) <=
                                        0
                                ? 'Cantidad no válida.'
                                : null,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: 16),
                    child: DropdownButtonFormField<String>(
                      initialValue: unit,
                      decoration: const InputDecoration(labelText: 'Unidad'),
                      items:
                          ['kg', 'g', 'L', 'mL']
                              .map(
                                (item) => DropdownMenuItem(
                                  value: item,
                                  child: Text(item),
                                ),
                              )
                              .toList(),
                      onChanged: (value) => unit = value ?? 'kg',
                    ),
                  ),
                ),
              ],
            ),
            const Text(
              'Registra la cantidad total que realmente utilizaste. Este campo no calcula ni recomienda dosis.',
              style: TextStyle(color: AgroColors.muted, fontSize: 12),
            ),
            gap,
          ],
          if (error != null) ErrorPanel(error!),
        ],
      ),
    ),
  );
}

class ActivityHistoryPage extends StatelessWidget {
  const ActivityHistoryPage({super.key});
  @override
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    final cropId = state.selectedCropId!;
    return AgroPage(
      title: 'Historia de tus labores',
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
        load: () => state.api.get('/crops/$cropId/activities'),
        builder: (data, reload) {
          final items = asList(data);
          return ListView(
            padding: const EdgeInsets.all(20),
            children: [
              const CropContext(),
              gap,
              if (state.queue.items.any(
                (item) => item['crop_id'] == cropId,
              )) ...[
                Surface(
                  color: AgroColors.orange.withValues(alpha: .1),
                  child: Text(
                    '${state.queue.items.where((item) => item['crop_id'] == cropId).length} registro(s) pendiente(s) de sincronizar. Revísalos en Configuración.',
                  ),
                ),
                gap,
              ],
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
                        style: const TextStyle(color: AgroColors.muted),
                      ),
                      if (stringOf(item['notes']).isNotEmpty) ...[
                        gap,
                        Text(item['notes'] as String),
                      ],
                      if (asJson(item['details'])['product'] != null) ...[
                        gap,
                        Text(
                          'Producto: ${asJson(item['details'])['product']}',
                          style: const TextStyle(color: AgroColors.muted),
                        ),
                      ],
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
