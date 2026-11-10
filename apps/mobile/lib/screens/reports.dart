import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';
import 'package:uuid/uuid.dart';

import '../core/api.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/ui.dart';

class ReportFormPage extends StatefulWidget {
  const ReportFormPage({
    super.key,
    required this.kind,
    this.initialTitle,
    this.openCamera = false,
  });
  final String kind;
  final String? initialTitle;
  final bool openCamera;
  @override
  State<ReportFormPage> createState() => _ReportFormPageState();
}

class _ReportFormPageState extends State<ReportFormPage> {
  final form = GlobalKey<FormState>();
  late final TextEditingController title;
  final notes = TextEditingController();
  late final Json crop;
  String soil = 'unknown';
  String symptom = 'unknown';
  String extent = 'unknown';
  String severity = 'unknown';
  DateTime observed = DateTime.now();
  final List<Json> photos = [];
  bool picking = false;
  @override
  void initState() {
    super.initState();
    crop = context.read<AppState>().crop!;
    title = TextEditingController(
      text:
          widget.initialTitle ??
          switch (widget.kind) {
            'plot' => 'Estado de la parcela',
            'crop' => 'Observación del cultivo',
            'visit' => 'Visita sin novedades',
            _ => 'Problema observado',
          },
    );
    if (widget.openCamera) {
      WidgetsBinding.instance.addPostFrameCallback(
        (_) => pick(ImageSource.camera),
      );
    }
  }

  @override
  void dispose() {
    title.dispose();
    notes.dispose();
    super.dispose();
  }

  Future<void> pick(ImageSource source) async {
    if (photos.length >= 3) {
      showMessage(context, 'Puedes adjuntar hasta 3 fotografías.');
      return;
    }
    setState(() => picking = true);
    try {
      final file = await ImagePicker().pickImage(
        source: source,
        maxWidth: 1800,
        maxHeight: 1800,
        imageQuality: 82,
      );
      if (file == null) return;
      final bytes = await file.readAsBytes();
      if (bytes.length > 5 * 1024 * 1024) {
        throw Exception(
          'Esta imagen supera 5 MB. Elige una imagen más pequeña.',
        );
      }
      if (mounted) {
        setState(
          () => photos.add({'name': file.name, 'bytes': base64Encode(bytes)}),
        );
      }
    } catch (failure) {
      if (mounted) showMessage(context, errorMessage(failure));
    } finally {
      if (mounted) setState(() => picking = false);
    }
  }

  void review() {
    if (!form.currentState!.validate()) return;
    final body = <String, dynamic>{
      'id': const Uuid().v4(),
      'kind': widget.kind,
      'title': title.text.trim(),
      'notes': notes.text.trim(),
      'observed_at': observed.toUtc().toIso8601String(),
      'severity': severity,
      'photo_paths': <String>[],
      'details': <String, dynamic>{
        if (widget.kind == 'plot') 'soil_condition': soil,
        if (widget.kind == 'crop' || widget.kind == 'incident')
          'symptom': symptom,
        if (widget.kind == 'crop' || widget.kind == 'incident')
          'extent': extent,
        if (widget.kind == 'visit') 'no_new_changes_observed': true,
      },
    };
    pushPage(
      context,
      ReportReviewPage(
        crop: crop,
        body: body,
        photos: photos.map((p) => Map<String, dynamic>.from(p)).toList(),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => AgroPage(
    title: switch (widget.kind) {
      'plot' => 'Estado de mi parcela',
      'crop' => 'Estado de mi cultivo',
      'visit' => 'Una visita sin novedades',
      _ => 'Reportar un problema',
    },
    subtitle:
        'Registra lo que observas. Puedes dejar como desconocido lo que aún no sabes.',
    bottom: PrimaryButton(
      'Revisar mi registro',
      orange: true,
      onPressed: picking ? null : review,
    ),
    child: Form(
      key: form,
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          CropContext(crop: crop),
          gap,
          if (widget.kind == 'visit') ...[
            const Surface(
              child: Row(
                children: [
                  Icon(
                    Icons.check_circle_outline,
                    color: AgroColors.lime,
                    size: 32,
                  ),
                  SizedBox(width: 15),
                  Expanded(
                    child: Text(
                      'Hoy no observé cambios nuevos',
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            gap,
            const Text(
              'Esta visita no cierra los reportes que sigan en revisión.',
              style: TextStyle(color: AgroColors.muted),
            ),
            gap,
          ] else
            formField('Título', title, required: true),
          if (widget.kind == 'plot') ...[
            const SectionTitle('¿Cómo está el suelo?'),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children:
                  {
                        'dry': 'Seco',
                        'moist': 'Húmedo',
                        'waterlogged': 'Encharcado',
                        'unknown': 'No estoy seguro',
                      }.entries
                      .map(
                        (entry) => ChoiceChip(
                          label: Text(entry.value),
                          selected: soil == entry.key,
                          onSelected: (_) => setState(() => soil = entry.key),
                        ),
                      )
                      .toList(),
            ),
            gap,
          ],
          if (widget.kind == 'crop' || widget.kind == 'incident') ...[
            DropdownButtonFormField<String>(
              initialValue: symptom,
              decoration: const InputDecoration(labelText: '¿Qué observas?'),
              items: const [
                DropdownMenuItem(
                  value: 'unknown',
                  child: Text('Quiero dejar una observación'),
                ),
                DropdownMenuItem(
                  value: 'spots',
                  child: Text('Manchas en hojas o frutos'),
                ),
                DropdownMenuItem(
                  value: 'yellowing',
                  child: Text('Amarillamiento'),
                ),
                DropdownMenuItem(
                  value: 'insects',
                  child: Text('Insectos o daños visibles'),
                ),
                DropdownMenuItem(
                  value: 'low_vigor',
                  child: Text('Menor vigor o marchitez'),
                ),
                DropdownMenuItem(value: 'other', child: Text('Otro cambio')),
              ],
              onChanged: (value) => symptom = value ?? 'unknown',
            ),
            gap,
            DropdownButtonFormField<String>(
              initialValue: extent,
              decoration: const InputDecoration(
                labelText: '¿Cuántas plantas observaste así?',
              ),
              items: const [
                DropdownMenuItem(
                  value: 'unknown',
                  child: Text('No estoy seguro'),
                ),
                DropdownMenuItem(value: 'few', child: Text('Unas pocas')),
                DropdownMenuItem(value: 'some', child: Text('Varias plantas')),
                DropdownMenuItem(value: 'many', child: Text('Muchas plantas')),
              ],
              onChanged: (value) => extent = value ?? 'unknown',
            ),
            gap,
          ],
          formField(
            widget.kind == 'visit'
                ? 'Una nota para tu historial (opcional)'
                : 'Describe lo que viste',
            notes,
            maxLines: 4,
            required: widget.kind == 'incident',
            hint: 'Lugar, cambios y detalles que consideres útiles',
          ),
          OutlinedButton.icon(
            onPressed: () async {
              final value = await showDatePicker(
                context: context,
                initialDate: observed,
                firstDate: DateTime(2000),
                lastDate: DateTime.now(),
              );
              if (value != null && mounted) setState(() => observed = value);
            },
            icon: const Icon(Icons.calendar_today_outlined),
            label: Text(dateLabel(observed.toIso8601String())),
          ),
          const SectionTitle('Fotografías'),
          const Text(
            'Acércate a la zona observada y procura buena luz. Hasta 3 imágenes.',
            style: TextStyle(color: AgroColors.muted),
          ),
          gap,
          if (photos.isNotEmpty)
            SizedBox(
              height: 120,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: photos.length,
                separatorBuilder: (_, __) => const SizedBox(width: 12),
                itemBuilder:
                    (context, index) => Stack(
                      children: [
                        ClipRRect(
                          borderRadius: BorderRadius.circular(14),
                          child: Image.memory(
                            base64Decode(photos[index]['bytes'] as String),
                            width: 140,
                            height: 120,
                            fit: BoxFit.cover,
                          ),
                        ),
                        Positioned(
                          top: 2,
                          right: 2,
                          child: IconButton.filled(
                            tooltip: 'Quitar imagen',
                            onPressed:
                                () => setState(() => photos.removeAt(index)),
                            icon: const Icon(Icons.close, size: 18),
                          ),
                        ),
                      ],
                    ),
              ),
            ),
          gap,
          Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: picking ? null : () => pick(ImageSource.camera),
                  icon: const Icon(Icons.photo_camera_outlined),
                  label: const Text('Cámara'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: picking ? null : () => pick(ImageSource.gallery),
                  icon: const Icon(Icons.photo_library_outlined),
                  label: const Text('Galería'),
                ),
              ),
            ],
          ),
          gap,
        ],
      ),
    ),
  );
}

class ReportReviewPage extends StatefulWidget {
  const ReportReviewPage({
    super.key,
    required this.crop,
    required this.body,
    required this.photos,
  });
  final Json crop;
  final Json body;
  final List<Json> photos;
  @override
  State<ReportReviewPage> createState() => _ReportReviewPageState();
}

class _ReportReviewPageState extends State<ReportReviewPage> {
  bool busy = false;
  String? error;
  Future<void> save() async {
    setState(() {
      busy = true;
      error = null;
    });
    final state = context.read<AppState>();
    try {
      final result = await state.queue.save(
        path: '/crops/${widget.crop['id']}/reports',
        cropId: widget.crop['id'] as String,
        body: widget.body,
        photos: widget.photos,
      );
      if (!result.queued) await state.refresh();
      if (mounted) {
        Navigator.of(context).pushReplacement(
          MaterialPageRoute<void>(
            builder: (_) => RecordSavedPage(record: result, isReport: true),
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
    title: 'Revisa tu reporte',
    subtitle: 'Comprueba los datos antes de guardarlos.',
    bottom: PrimaryButton(
      'Guardar reporte',
      orange: true,
      busy: busy,
      onPressed: save,
    ),
    child: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        CropContext(crop: widget.crop),
        gap,
        if (widget.photos.isNotEmpty) ...[
          ClipRRect(
            borderRadius: BorderRadius.circular(19),
            child: Image.memory(
              base64Decode(widget.photos.first['bytes'] as String),
              height: 230,
              width: double.infinity,
              fit: BoxFit.cover,
            ),
          ),
          gap,
        ],
        Surface(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                widget.body['title'] as String,
                style: Theme.of(context).textTheme.titleLarge,
              ),
              smallGap,
              Text(
                dateLabel(widget.body['observed_at']),
                style: const TextStyle(color: AgroColors.muted),
              ),
              gap,
              Text(
                stringOf(widget.body['notes']).isEmpty
                    ? 'Sin notas adicionales.'
                    : widget.body['notes'] as String,
              ),
              if (widget.photos.isNotEmpty) ...[
                gap,
                Text(
                  '${widget.photos.length} fotografía(s) adjunta(s)',
                  style: const TextStyle(color: AgroColors.muted),
                ),
              ],
            ],
          ),
        ),
        gap,
        const Surface(
          child: Text(
            'El reporte describe tus observaciones. La orientación inicial y una revisión agronómica se consultan después de sincronizar.',
          ),
        ),
        gap,
        OutlinedButton.icon(
          onPressed: busy ? null : () => Navigator.pop(context),
          icon: const Icon(Icons.edit_outlined),
          label: const Text('Corregir información'),
        ),
        if (error != null) ...[gap, ErrorPanel(error!)],
      ],
    ),
  );
}

class RecordSavedPage extends StatelessWidget {
  const RecordSavedPage({
    super.key,
    required this.record,
    this.isReport = false,
  });
  final SavedRecord record;
  final bool isReport;
  @override
  Widget build(BuildContext context) => AgroPage(
    title: record.queued ? 'Guardado en este dispositivo' : 'Registro guardado',
    subtitle:
        record.queued
            ? 'Pendiente de sincronización'
            : 'Tu historial ya está actualizado.',
    child: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const SizedBox(height: 30),
        Icon(
          record.queued
              ? Icons.cloud_upload_outlined
              : Icons.check_circle_outline,
          size: 88,
          color: record.queued ? AgroColors.orange : AgroColors.lime,
        ),
        const SizedBox(height: 30),
        const CropContext(),
        gap,
        Surface(
          child: Text(
            record.queued
                ? 'No se pudo confirmar el envío. Tu registro quedó guardado localmente y se enviará cuando vuelvas a sincronizar. No cierres sesión antes de enviarlo.'
                : 'El registro está disponible en el historial de este cultivo.',
          ),
        ),
        const SizedBox(height: 28),
        if (!record.queued && isReport) ...[
          PrimaryButton(
            'Ver orientación y seguimiento',
            orange: true,
            onPressed:
                () => Navigator.of(context).pushReplacement(
                  MaterialPageRoute<void>(
                    builder: (_) => ReportDetailPage(id: record.id),
                  ),
                ),
          ),
          gap,
        ],
        PrimaryButton(
          'Volver a mi cultivo',
          onPressed:
              () => Navigator.of(context).popUntil((route) => route.isFirst),
        ),
        if (record.queued) ...[
          gap,
          OutlinedButton(
            onPressed: () async {
              await context.read<AppState>().sync();
              if (context.mounted) {
                showMessage(
                  context,
                  'Revisa el estado de tus registros en Configuración → Sincronización.',
                );
                Navigator.of(context).popUntil((route) => route.isFirst);
              }
            },
            child: const Text('Intentar sincronizar'),
          ),
        ],
      ],
    ),
  );
}

class ReportsPage extends StatefulWidget {
  const ReportsPage({super.key});
  @override
  State<ReportsPage> createState() => _ReportsPageState();
}

class _ReportsPageState extends State<ReportsPage> {
  String filter = 'all';
  @override
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    final cropId = state.selectedCropId!;
    return AgroPage(
      title: 'Historial de reportes',
      child: RemoteBody(
        load: () => state.api.get('/crops/$cropId/reports'),
        builder: (data, reload) {
          final reports =
              asList(data)
                  .where(
                    (report) => filter == 'all' || report['status'] == filter,
                  )
                  .toList();
          return ListView(
            padding: const EdgeInsets.all(20),
            children: [
              const CropContext(),
              gap,
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children:
                      {
                            'all': 'Todos',
                            'review_requested': 'En seguimiento',
                            'reviewed': 'Revisados',
                          }.entries
                          .map(
                            (entry) => Padding(
                              padding: const EdgeInsets.only(right: 8),
                              child: ChoiceChip(
                                label: Text(entry.value),
                                selected: filter == entry.key,
                                onSelected:
                                    (_) => setState(() => filter = entry.key),
                              ),
                            ),
                          )
                          .toList(),
                ),
              ),
              gap,
              if (reports.isEmpty)
                const EmptyState(
                  title: 'Aún no hay reportes aquí',
                  message:
                      'Tus próximas observaciones aparecerán en este historial.',
                ),
              for (final report in reports) ...[
                Surface(
                  onTap: () async {
                    await pushPage(
                      context,
                      ReportDetailPage(id: report['id'] as String),
                    );
                    reload();
                  },
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          const Icon(
                            Icons.description_outlined,
                            color: AgroColors.lime,
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              stringOf(report['title']),
                              style: Theme.of(context).textTheme.titleMedium,
                            ),
                          ),
                          const Icon(Icons.chevron_right),
                        ],
                      ),
                      gap,
                      StatusPill(
                        statusLabels[report['status']] ?? 'Registrado',
                        orange: report['status'] == 'review_requested',
                      ),
                      smallGap,
                      Text(
                        dateLabel(report['observed_at']),
                        style: const TextStyle(color: AgroColors.muted),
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

class ReportDetailPage extends StatelessWidget {
  const ReportDetailPage({super.key, required this.id});
  final String id;
  @override
  Widget build(BuildContext context) {
    final api = context.read<AppState>().api;
    return AgroPage(
      title: 'Tu observación',
      child: RemoteBody(
        load:
            () => Future.wait([
              api.get('/reports/$id'),
              api.get('/reports/$id/guidance'),
              api.get('/reports/$id/reviews'),
            ]),
        builder: (data, reload) {
          final results = data as List;
          final report = asJson(results[0]);
          final guidance = asJson(results[1]);
          final reviews = asList(results[2]);
          final photos = (report['photo_paths'] as List? ?? []).cast<String>();
          return ListView(
            padding: const EdgeInsets.all(20),
            children: [
              StatusPill(
                statusLabels[report['status']] ?? 'Registrado',
                orange: report['status'] == 'review_requested',
              ),
              gap,
              Text(
                stringOf(report['title']),
                style: Theme.of(context).textTheme.headlineMedium,
              ),
              smallGap,
              Text(
                dateLabel(report['observed_at']),
                style: const TextStyle(color: AgroColors.muted),
              ),
              gap,
              for (final photo in photos) ...[SignedPhoto(photo), gap],
              if (stringOf(report['notes']).isNotEmpty) ...[
                Surface(child: Text(report['notes'] as String)),
                gap,
              ],
              const SectionTitle('Orientación inicial'),
              Surface(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const StatusPill('Causa sin confirmar', orange: true),
                    gap,
                    Text(
                      stringOf(
                        guidance['summary'],
                        'Registra más contexto y observa cómo evoluciona.',
                      ),
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    gap,
                    for (final action in guidance['actions'] as List? ?? [])
                      Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Icon(
                              Icons.arrow_forward,
                              size: 18,
                              color: AgroColors.lime,
                            ),
                            const SizedBox(width: 9),
                            Expanded(child: Text(action.toString())),
                          ],
                        ),
                      ),
                    const Text(
                      'Orientación basada en reglas de observación. No es un diagnóstico ni una receta de aplicación.',
                      style: TextStyle(color: AgroColors.muted, fontSize: 12),
                    ),
                  ],
                ),
              ),
              if (asList(guidance['context']).isNotEmpty) ...[
                const SectionTitle('Guías relacionadas'),
                for (final guide in asList(guidance['context'])) ...[
                  Surface(
                    padding: const EdgeInsets.symmetric(horizontal: 10),
                    child: ExpansionTile(
                      title: Text(stringOf(guide['title'])),
                      children: [
                        Padding(
                          padding: const EdgeInsets.fromLTRB(12, 0, 12, 18),
                          child: Text(stringOf(guide['body'])),
                        ),
                      ],
                    ),
                  ),
                  smallGap,
                ],
              ],
              const SectionTitle('Revisión agronómica'),
              if (reviews.isEmpty) ...[
                Surface(
                  child: Text(
                    report['status'] == 'review_requested' ||
                            report['status'] == 'in_review'
                        ? 'Tu solicitud está pendiente de una respuesta profesional. La disponibilidad depende de los agrónomos asignados a este cultivo.'
                        : 'Puedes solicitar que un agrónomo revise lo que has registrado.',
                  ),
                ),
                gap,
              ],
              for (final review in reviews) ...[
                Surface(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Row(
                        children: [
                          Icon(Icons.verified_outlined, color: AgroColors.lime),
                          SizedBox(width: 8),
                          Text(
                            'Respuesta del agrónomo',
                            style: TextStyle(fontWeight: FontWeight.w700),
                          ),
                        ],
                      ),
                      smallGap,
                      Text(
                        dateLabel(review['created_at']),
                        style: const TextStyle(color: AgroColors.muted),
                      ),
                      gap,
                      Text(stringOf(review['summary'])),
                      for (final recommendation
                          in review['recommendations'] as List? ?? [])
                        Padding(
                          padding: const EdgeInsets.only(top: 10),
                          child: Text('• $recommendation'),
                        ),
                    ],
                  ),
                ),
                gap,
              ],
              if (report['status'] == 'saved')
                PrimaryButton(
                  'Solicitar revisión',
                  orange: true,
                  onPressed: () async {
                    try {
                      await api.post('/reports/$id/request-review');
                      if (context.mounted) {
                        showMessage(context, 'Revisión solicitada.');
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
              ActionRow(
                icon: Icons.timeline,
                title: 'Seguimiento de la solicitud',
                subtitle: 'Consulta el estado de tu reporte',
                onTap:
                    () => pushPage(
                      context,
                      ReviewTimelinePage(report: report, reviews: reviews),
                    ),
              ),
            ],
          );
        },
      ),
    );
  }
}

class ReviewTimelinePage extends StatelessWidget {
  const ReviewTimelinePage({
    super.key,
    required this.report,
    required this.reviews,
  });
  final Json report;
  final List<Json> reviews;
  @override
  Widget build(BuildContext context) {
    final requested = report['status'] != 'saved';
    final answered = reviews.isNotEmpty;
    return AgroPage(
      title: 'Seguimiento de la revisión',
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Surface(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  stringOf(report['title']),
                  style: Theme.of(context).textTheme.titleLarge,
                ),
                gap,
                StatusPill(
                  statusLabels[report['status']] ?? 'Registrado',
                  orange: !answered,
                ),
              ],
            ),
          ),
          const SizedBox(height: 30),
          timelineTile(
            'Reporte registrado',
            dateLabel(report['created_at']),
            true,
          ),
          timelineTile(
            'Revisión solicitada',
            requested ? 'Solicitud recibida' : 'Aún no solicitada',
            requested,
          ),
          timelineTile(
            'Respuesta profesional',
            answered
                ? dateLabel(reviews.first['created_at'])
                : 'Pendiente de revisión',
            answered,
          ),
          gap,
          const Surface(
            child: Text(
              'Verás la respuesta en el detalle del reporte y en tus notificaciones cuando esté disponible.',
            ),
          ),
        ],
      ),
    );
  }

  Widget timelineTile(String title, String subtitle, bool completed) => Padding(
    padding: const EdgeInsets.only(bottom: 28),
    child: Row(
      children: [
        Icon(
          completed ? Icons.check_circle : Icons.radio_button_unchecked,
          color: completed ? AgroColors.lime : AgroColors.muted,
          size: 32,
        ),
        const SizedBox(width: 16),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: const TextStyle(
                  fontWeight: FontWeight.w700,
                  fontSize: 17,
                ),
              ),
              smallGap,
              Text(subtitle, style: const TextStyle(color: AgroColors.muted)),
            ],
          ),
        ),
      ],
    ),
  );
}
