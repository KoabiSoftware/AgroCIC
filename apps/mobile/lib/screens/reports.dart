import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';
import 'package:uuid/uuid.dart';

import '../core/api.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/ui.dart';

bool get _supportsPhotoCapture =>
    kIsWeb ||
    defaultTargetPlatform == TargetPlatform.android ||
    defaultTargetPlatform == TargetPlatform.iOS;

const reportLocations = {
  'unknown': 'Por confirmar',
  'same_sector': 'Mismo sector',
  'same_plant': 'Misma planta',
  'different': 'Otro lugar',
};

class ReportAssistantPage extends StatelessWidget {
  const ReportAssistantPage({super.key, required this.reportId});
  final String reportId;

  @override
  Widget build(BuildContext context) => AgroPage(
    title: 'Orientación de la observación',
    child: RemoteBody(
      listenToRefresh: false,
      load:
          () =>
              context.read<AppState>().api.post('/reports/$reportId/assistant'),
      builder: (value, _) {
        final result = asJson(value);
        return ListView(
          padding: fieldPagePadding,
          children: [
            SectionTitle(
              const {'gemini', 'openai'}.contains(result['source'])
                  ? 'Sugerencia de IA'
                  : 'Orientación del historial',
            ),
            if (result['provider_status'] != 'available')
              const Text(
                'La consulta de IA está indisponible. Tu reporte sigue guardado.',
              ),
            if (result['image_quality'] == 'unclear')
              const Text(
                'La foto es poco clara. Puedes añadir otra como seguimiento.',
              ),
            if (stringOf(result['signal']).isNotEmpty)
              Text(stringOf(result['signal'])),
            gap,
            Surface(child: Text(stringOf(result['question']))),
            if (asList(result['related_guides']).isNotEmpty)
              const SectionTitle(
                'Fichas relacionadas (no constituyen diagnóstico)',
              ),
            for (final item in asList(result['related_guides']))
              Text(stringOf(item['title'])),
            if (result['review_requested'] == true)
              const Text(
                'La observación quedó en la lista de revisión agronómica.',
              ),
            const SectionTitle('Qué falta confirmar'),
            const Text(
              'La causa requiere verificación en la parcela o revisión del agrónomo.',
            ),
            for (final previous in asList(result['antecedents']))
              ActionRow(
                icon: Icons.history,
                title: stringOf(previous['title']),
                subtitle: dateLabel(previous['observed_at']),
                onTap:
                    () => pushPage(
                      context,
                      ReportDetailPage(id: stringOf(previous['id'])),
                    ),
              ),
          ],
        );
      },
    ),
  );
}

List<String> reportAnswers(Json report) {
  final details = asJson(report['details']);
  const labels = {
    'dry': 'Seco',
    'moist': 'Húmedo',
    'waterlogged': 'Encharcado',
    'spots': 'Manchas en hojas o frutos',
    'yellowing': 'Amarillamiento',
    'insects': 'Insectos o daños visibles',
    'low_vigor': 'Menor vigor o marchitez',
    'other': 'Otro cambio',
    'few': 'Unas pocas',
    'some': 'Varias plantas',
    'many': 'Muchas plantas',
  };
  const vigor = {'low': 'Bajo', 'medium': 'Medio', 'high': 'Alto'};
  const foliage = {
    'yellowish': 'Amarillentas',
    'light_green': 'Verdes claras',
    'dark_green': 'Verdes oscuras',
  };
  const health = {'poor': 'Mala', 'fair': 'Regular', 'good': 'Buena'};
  const incidents = {
    'waterlogging': 'Suelo encharcado',
    'standing_water': 'Acumulación de agua',
    'physical_damage': 'Daños físicos',
    'frost': 'Helada',
    'strong_wind': 'Viento fuerte',
    'other': 'Otra incidencia',
  };
  return [
    if (details['no_new_changes_observed'] == true) 'Visita sin novedades',
    if (labels[details['symptom']] case final option?) 'Observación · $option',
    if (labels[details['soil_condition']] case final option?) 'Suelo · $option',
    if (labels[details['extent']] case final option?) 'Plantas · $option',
    if (details['rain'] == 'no') 'Lluvia · No',
    if (details['rain'] == 'yes')
      'Lluvia · ${details['rain_duration_minutes'] != null
          ? '${details['rain_duration_minutes']} min'
          : details['rain_duration_over_minutes'] != null
          ? 'Más de ${details['rain_duration_over_minutes']} min'
          : 'Sí'}',
    if (vigor[details['vigor']] case final value?) 'Vigor · $value',
    if (foliage[details['leaf_color']] case final value?) 'Hojas · $value',
    if (health[details['apparent_health']] case final value?)
      'Sanidad aparente · $value',
    if (incidents[details['incident_type']] case final value?)
      'Incidencia · $value',
    if (details['incident_description'] case final String description)
      description,
    if (details['sector'] case final String sector) 'Sector o planta · $sector',
    if (details['parent_report_id'] != null)
      'Seguimiento · ${reportLocations[details['location_match']] ?? 'Por confirmar'}',
  ];
}

class ReportFormPage extends StatefulWidget {
  const ReportFormPage({
    super.key,
    required this.kind,
    this.initialTitle,
    this.openCamera = false,
    this.parentReport,
    this.libraryEntryId,
  });
  final String kind;
  final String? initialTitle;
  final bool openCamera;
  final Json? parentReport;
  final String? libraryEntryId;
  @override
  State<ReportFormPage> createState() => _ReportFormPageState();
}

class _ReportFormPageState extends State<ReportFormPage> {
  final form = GlobalKey<FormState>();
  final notes = TextEditingController();
  final sector = TextEditingController();
  final rainMinutes = TextEditingController();
  final incidentDescription = TextEditingController();
  String locationMatch = 'unknown';
  late String kind;
  late final Json crop;
  String soil = 'unknown';
  String? rain;
  String duration = '60';
  String? vigor;
  String? leafColor;
  String? apparentHealth;
  String? incident;
  String symptom = 'unknown';
  String extent = 'unknown';
  String severity = 'unknown';
  DateTime observed = DateTime.now();
  final List<Json> photos = [];
  bool picking = false;
  bool reviewing = false;
  String get observationTitle =>
      kind == 'visit'
          ? 'Visita sin novedades'
          : widget.initialTitle ??
              switch (kind) {
                'plot' => 'Estado de mi parcela',
                'crop' => 'Estado de mi cultivo',
                _ => 'Incidencia en mi parcela',
              };

  @override
  void initState() {
    super.initState();
    final app = context.read<AppState>();
    final parentCrop = widget.parentReport?['crop_id'];
    crop =
        app.crops.where((entry) => entry['id'] == parentCrop).firstOrNull ??
        app.crop!;
    kind = widget.kind;
    if (widget.openCamera) {
      WidgetsBinding.instance.addPostFrameCallback(
        (_) => pick(
          _supportsPhotoCapture ? ImageSource.camera : ImageSource.gallery,
        ),
      );
    }
  }

  @override
  void dispose() {
    notes.dispose();
    sector.dispose();
    rainMinutes.dispose();
    incidentDescription.dispose();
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
        maxWidth: 1600,
        maxHeight: 1600,
        imageQuality: 77,
      );
      if (file == null) return;
      final bytes = await file.readAsBytes();
      if (bytes.length > 1800 * 1024) {
        throw Exception(
          'Esta imagen es demasiado grande para guardarla en campo. Elige una imagen más pequeña.',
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

  Future<void> review() async {
    if (reviewing || !form.currentState!.validate()) return;
    final previous = DateTime.tryParse(
      stringOf(widget.parentReport?['observed_at']),
    );
    if (observed.isAfter(DateTime.now().add(const Duration(minutes: 5))) ||
        (previous != null && observed.isBefore(previous))) {
      showMessage(
        context,
        previous == null
            ? 'Indica cuándo observaste la parcela.'
            : 'La fecha y hora del seguimiento deben ser posteriores al reporte anterior.',
      );
      return;
    }
    final body = <String, dynamic>{
      'id': const Uuid().v4(),
      'kind': kind,
      'title': observationTitle,
      'notes': notes.text.trim(),
      'observed_at': observed.toUtc().toIso8601String(),
      'severity': severity,
      'photo_paths': <String>[],
      'details': <String, dynamic>{
        if (kind == 'plot') 'soil_condition': soil,
        if (kind == 'plot' && rain != null) 'rain': rain,
        if (kind == 'plot' && rain == 'yes' && duration == 'more')
          'rain_duration_over_minutes': 120,
        if (kind == 'plot' && rain == 'yes' && duration != 'more')
          'rain_duration_minutes': int.parse(
            duration == 'custom' ? rainMinutes.text.trim() : duration,
          ),
        if (kind == 'crop' && vigor != null) 'vigor': vigor,
        if (kind == 'crop' && leafColor != null) 'leaf_color': leafColor,
        if (kind == 'crop' && apparentHealth != null)
          'apparent_health': apparentHealth,
        if (kind == 'incident' && incident != null) 'incident_type': incident,
        if (kind == 'incident' && incident == 'other')
          'incident_description': incidentDescription.text.trim(),
        if (widget.libraryEntryId != null)
          'library_entry_id': widget.libraryEntryId,
        if (kind == 'crop' || kind == 'incident') 'symptom': symptom,
        if (kind == 'crop' || kind == 'incident') 'extent': extent,
        if (kind == 'visit') 'no_new_changes_observed': true,
        if (sector.text.trim().isNotEmpty) 'sector': sector.text.trim(),
        if (widget.parentReport != null) ...{
          'parent_report_id': widget.parentReport!['id'],
          'location_match': locationMatch,
        },
      },
    };
    setState(() => reviewing = true);
    final saved = await Navigator.of(context).push<SavedRecord>(
      MaterialPageRoute(
        builder:
            (_) => ReportReviewPage(
              crop: crop,
              body: body,
              photos: photos.map((p) => Map<String, dynamic>.from(p)).toList(),
            ),
      ),
    );
    if (!mounted) return;
    setState(() => reviewing = false);
    if (saved != null) {
      Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(
          builder: (_) => RecordSavedPage(record: saved, isReport: true),
        ),
      );
    }
  }

  Widget observationChoice(
    String caption,
    String? value,
    Map<String, String> choices,
    ValueChanged<String?> change,
  ) {
    return DropdownButtonFormField<String>(
      isExpanded: true,
      initialValue: value ?? '',
      decoration: InputDecoration(labelText: caption),
      items: [
        for (final option in {'': 'Sin registrar', ...choices}.entries)
          DropdownMenuItem(value: option.key, child: Text(option.value)),
      ],
      onChanged: (next) => setState(() => change(next == '' ? null : next)),
    );
  }

  @override
  Widget build(BuildContext context) => AgroPage(
    title: switch (kind) {
      'plot' => 'Estado de mi parcela',
      'crop' => 'Estado de mi cultivo',
      'visit' => 'Una visita sin novedades',
      _ => 'Registrar observación',
    },
    subtitle:
        'Registra lo que observas. Puedes dejar como desconocido lo que aún no sabes.',
    bottom: PrimaryButton(
      'Revisar mi registro',
      orange: true,
      onPressed: picking || reviewing ? null : review,
    ),
    child: Form(
      key: form,
      child: ListView(
        padding: fieldPagePadding,
        children: [
          CropContext(crop: crop),
          gap,
          if (widget.openCamera) ...[
            DropdownButtonFormField<String>(
              initialValue: kind,
              decoration: const InputDecoration(
                labelText: 'Categoría de la observación',
              ),
              items: const [
                DropdownMenuItem(value: 'plot', child: Text('Mi parcela')),
                DropdownMenuItem(value: 'crop', child: Text('Mi cultivo')),
                DropdownMenuItem(
                  value: 'incident',
                  child: Text('Reportar problema'),
                ),
              ],
              onChanged: (value) => setState(() => kind = value ?? 'incident'),
            ),
            gap,
          ],
          if (widget.parentReport case final parent?) ...[
            Text(
              'Seguimiento de ${parent['title']} · ${dateLabel(parent['observed_at'])}',
            ),
            DropdownButtonFormField<String>(
              initialValue: locationMatch,
              decoration: const InputDecoration(
                labelText: 'Lugar de la observación',
              ),
              items:
                  reportLocations.entries
                      .map(
                        (entry) => DropdownMenuItem(
                          value: entry.key,
                          child: Text(entry.value),
                        ),
                      )
                      .toList(),
              onChanged: (value) => locationMatch = value ?? 'unknown',
            ),
            gap,
          ],
          const SectionTitle('Fotografías'),
          Text(
            'Acércate a la zona observada y procura buena luz. Hasta 3 imágenes.',
            style: TextStyle(color: context.agroColors.muted),
          ),
          gap,
          if (photos.isNotEmpty)
            SizedBox(
              height: 156,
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
                            width:
                                photos.length == 1
                                    ? (MediaQuery.sizeOf(context).width - 40)
                                        .clamp(180.0, 600.0)
                                        .toDouble()
                                    : 150,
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
              if (_supportsPhotoCapture)
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: picking ? null : () => pick(ImageSource.camera),
                    icon: const Icon(Icons.photo_camera_outlined),
                    label: const Text('Tomar foto'),
                  ),
                ),
              if (_supportsPhotoCapture) const SizedBox(width: 12),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: picking ? null : () => pick(ImageSource.gallery),
                  icon: const Icon(Icons.photo_library_outlined),
                  label: const Text('Elegir archivo'),
                ),
              ),
            ],
          ),
          gap,
          if (kind == 'visit') ...[
            Surface(
              child: Row(
                children: [
                  Icon(
                    Icons.check_circle_outline,
                    color: context.agroColors.accent,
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
            Text(
              'Esta visita no cierra los reportes que sigan en revisión.',
              style: TextStyle(color: context.agroColors.muted),
            ),
            gap,
          ] else
            Text(
              observationTitle,
              style: Theme.of(context).textTheme.titleMedium,
            ),
          if (kind == 'plot') ...[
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
                          selectedColor: context.agroColors.fieldHighlight,
                          selected: soil == entry.key,
                          onSelected: (_) => setState(() => soil = entry.key),
                        ),
                      )
                      .toList(),
            ),
            gap,
            observationChoice('¿Llovió en tu parcela?', rain, {
              'yes': 'Sí',
              'no': 'No',
            }, (value) => rain = value),
            gap,
            if (rain == 'yes') ...[
              DropdownButtonFormField<String>(
                initialValue: duration,
                decoration: const InputDecoration(
                  labelText: '¿Cuánto duró la lluvia?',
                ),
                items: [
                  for (final item
                      in const {
                        '60': 'Una hora',
                        '120': 'Dos horas',
                        'more': 'Más de dos horas',
                        'custom': 'Indicar la duración',
                      }.entries)
                    DropdownMenuItem(value: item.key, child: Text(item.value)),
                ],
                onChanged: (value) => setState(() => duration = value ?? '60'),
              ),
              gap,
              if (duration == 'custom') ...[
                TextFormField(
                  controller: rainMinutes,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'Duración en minutos',
                  ),
                  validator: (value) {
                    final minutes = int.tryParse(value?.trim() ?? '');
                    return minutes != null && minutes >= 1 && minutes <= 1440
                        ? null
                        : 'Indica entre 1 y 1440 minutos.';
                  },
                ),
                gap,
              ],
            ],
          ],
          if (kind == 'crop') ...[
            observationChoice('Vigor de las plantas', vigor, {
              'low': 'Bajo',
              'medium': 'Medio',
              'high': 'Alto',
            }, (value) => vigor = value),
            gap,
            observationChoice('Color de las hojas', leafColor, {
              'yellowish': 'Amarillentas',
              'light_green': 'Verdes claras',
              'dark_green': 'Verdes oscuras',
            }, (value) => leafColor = value),
            gap,
            observationChoice('Sanidad aparente', apparentHealth, {
              'poor': 'Mala',
              'fair': 'Regular',
              'good': 'Buena',
            }, (value) => apparentHealth = value),
            gap,
          ],
          if (widget.libraryEntryId != null) ...[
            const Text(
              'Registra las señales que observaste. El reporte quedará en el historial como observación de campo.',
            ),
            smallGap,
          ],
          if (kind == 'incident' && widget.libraryEntryId == null) ...[
            observationChoice('¿Qué ocurrió?', incident, {
              'waterlogging': 'Suelo encharcado',
              'standing_water': 'Acumulación de agua',
              'physical_damage': 'Daños físicos',
              'frost': 'Helada',
              'strong_wind': 'Viento fuerte',
              'other': 'Otro problema',
            }, (value) => incident = value),
            gap,
            if (incident == 'other') ...[
              TextFormField(
                controller: incidentDescription,
                maxLength: 300,
                decoration: const InputDecoration(
                  labelText: 'Describe la incidencia',
                ),
                validator:
                    (value) =>
                        value == null || value.trim().isEmpty
                            ? 'Cuéntanos qué ocurrió.'
                            : null,
              ),
              gap,
            ],
          ],
          if (kind == 'crop' || kind == 'incident') ...[
            DropdownButtonFormField<String>(
              isExpanded: true,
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
              isExpanded: true,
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
            kind == 'visit'
                ? 'Una nota para tu historial (opcional)'
                : 'Describe lo que viste',
            notes,
            maxLines: 4,
            required: kind == 'incident',
            hint: 'Lugar, cambios y detalles que consideres útiles',
          ),
          if (kind != 'visit') formField('Sector o planta (opcional)', sector),
          OutlinedButton.icon(
            onPressed: () async {
              final value = await showDatePicker(
                context: context,
                initialDate: observed,
                firstDate: DateTime(2000),
                lastDate: DateTime.now(),
              );
              if (value != null && mounted) {
                setState(
                  () =>
                      observed = DateTime(
                        value.year,
                        value.month,
                        value.day,
                        observed.hour,
                        observed.minute,
                        observed.second,
                      ),
                );
              }
            },
            icon: const Icon(Icons.calendar_today_outlined),
            label: Text(dateLabel(observed.toIso8601String())),
          ),
          OutlinedButton.icon(
            onPressed: () async {
              final value = await showTimePicker(
                context: context,
                initialTime: TimeOfDay.fromDateTime(observed),
              );
              if (value != null && mounted) {
                setState(
                  () =>
                      observed = DateTime(
                        observed.year,
                        observed.month,
                        observed.day,
                        value.hour,
                        value.minute,
                      ),
                );
              }
            },
            icon: const Icon(Icons.schedule),
            label: Text(
              'Hora · ${TimeOfDay.fromDateTime(observed).format(context)}',
            ),
          ),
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
    if (busy) return;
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
        independentPhotos: true,
      );
      if (!result.queued) await state.refresh();
      if (mounted) {
        Navigator.of(context).pop(result);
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
      padding: fieldPagePadding,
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
                style: TextStyle(color: context.agroColors.muted),
              ),
              for (final answer in reportAnswers(widget.body)) Text(answer),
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
                  style: TextStyle(color: context.agroColors.muted),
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
  Widget build(BuildContext context) {
    final pending =
        context
            .watch<AppState>()
            .queue
            .items
            .where((item) => item['id'] == record.id)
            .firstOrNull;
    final reportReceived = isReport && pending?['report_saved'] == true;
    return AgroPage(
      title:
          reportReceived
              ? 'Reporte recibido'
              : record.queued
              ? 'Guardado en este dispositivo'
              : 'Registro guardado',
      subtitle:
          record.queued
              ? 'Pendiente de sincronización'
              : 'Tu historial ya está actualizado.',
      child: ListView(
        padding: fieldPagePadding,
        children: [
          const SizedBox(height: 30),
          Icon(
            record.queued
                ? Icons.cloud_upload_outlined
                : Icons.check_circle_outline,
            size: 88,
            color:
                record.queued
                    ? context.agroColors.orange
                    : context.agroColors.green,
          ),
          const SizedBox(height: 30),
          const CropContext(),
          gap,
          Surface(
            child: Text(
              reportReceived
                  ? 'El reporte ya está en tu historial. Quedan fotografías pendientes de envío.'
                  : record.queued
                  ? 'Tu registro quedó guardado para esta cuenta y se enviará cuando vuelvas a sincronizar.'
                  : 'El registro está disponible en el historial de este cultivo.',
            ),
          ),
          const SizedBox(height: 28),
          if (isReport && (!record.queued || reportReceived)) ...[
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
}

class ReportsPage extends StatefulWidget {
  const ReportsPage({super.key, this.forReview = false});
  final bool forReview;
  @override
  State<ReportsPage> createState() => _ReportsPageState();
}

class _ReportsPageState extends State<ReportsPage> {
  String filter = 'all';
  String query = '';
  DateTime? day;
  String? loadedCrop;
  List<Json> older = [];
  bool exhausted = false;
  bool loadingOlder = false;
  Future<void> loadOlder(AppState state, String cropId, String before) async {
    if (loadingOlder) return;
    final sessionEpoch = state.api.sessionEpoch;
    setState(() => loadingOlder = true);
    try {
      final rows = asList(
        await state.downloaded('/crops/$cropId/reports?before=$before'),
      );
      if (!mounted ||
          state.selectedCropId != cropId ||
          state.api.sessionEpoch != sessionEpoch) {
        return;
      }
      setState(() {
        older = [if (loadedCrop == cropId) ...older, ...rows];
        loadedCrop = cropId;
        exhausted = rows.length < 500;
      });
    } catch (_) {
      if (mounted) {
        showMessage(context, 'Conéctate para cargar más observaciones.');
      }
    } finally {
      if (mounted) setState(() => loadingOlder = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    final cropId = state.selectedCropId!;
    return AgroPage(
      title:
          widget.forReview ? 'Consultar al agrónomo' : 'Historial de reportes',
      child: RemoteBody(
        key: ValueKey((cropId, context.watch<AppState>().recordsRevision)),
        keepData: true,
        initialData: state.cachedDownload('/crops/$cropId/reports'),
        load: () => state.downloaded('/crops/$cropId/reports'),
        builder: (data, reload) {
          final latest = asList(data);
          final all =
              <String, Json>{
                for (final item in latest) stringOf(item['id']): item,
                if (loadedCrop == cropId)
                  for (final item in older)
                    if (!latest.any((row) => row['id'] == item['id']))
                      stringOf(item['id']): item,
              }.values.toList();
          final dayKey = day?.toIso8601String().substring(0, 10);
          final dated = all.where(
            (report) =>
                dayKey == null ||
                DateTime.tryParse(stringOf(report['observed_at']))
                        ?.toUtc()
                        .subtract(const Duration(hours: 5))
                        .toIso8601String()
                        .substring(0, 10) ==
                    dayKey,
          );
          final reports =
              dated.where((report) {
                final statusMatches =
                    filter == 'all' ||
                    report['status'] == filter ||
                    (filter == 'review_requested' &&
                        report['status'] == 'in_review');
                final searchable =
                    '${report['title'] ?? ''} ${report['notes'] ?? ''}'
                        .toLowerCase();
                return statusMatches &&
                    searchable.contains(query.trim().toLowerCase());
              }).toList();
          return ListView(
            padding: fieldPagePadding,
            children: [
              const CropContext(),
              gap,
              if (widget.forReview) ...[
                ActionRow(
                  icon: Icons.add_a_photo_outlined,
                  title: 'Reportar un problema',
                  subtitle: 'Registra lo que ves en esta parcela',
                  onTap: () async {
                    await pushPage(
                      context,
                      const ReportFormPage(kind: 'incident'),
                    );
                    if (context.mounted) reload();
                  },
                ),
                gap,
                const Text(
                  'Elige un reporte y solicita una revisión. Cuando el agrónomo responda, abre ese reporte para leer su respuesta.',
                ),
                gap,
              ] else ...[
                Wrap(
                  spacing: 8,
                  children: [
                    OutlinedButton.icon(
                      onPressed: () async {
                        final date = await showDatePicker(
                          context: context,
                          initialDate: day ?? DateTime.now(),
                          firstDate: DateTime(2000),
                          lastDate: DateTime.now(),
                        );
                        if (date != null && mounted) setState(() => day = date);
                      },
                      icon: const Icon(Icons.calendar_today_outlined),
                      label: Text(day == null ? 'Consultar un día' : dayKey!),
                    ),
                    if (day != null)
                      TextButton(
                        onPressed: () => setState(() => day = null),
                        child: const Text('Todas las fechas'),
                      ),
                  ],
                ),
                TextField(
                  onChanged: (value) => setState(() => query = value),
                  decoration: const InputDecoration(
                    prefixIcon: Icon(Icons.search),
                    labelText: 'Buscar reporte',
                  ),
                ),
                smallGap,
              ],
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children:
                      {
                            'all': 'Todos',
                            if (widget.forReview) 'saved': 'Por solicitar',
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
                EmptyState(
                  title:
                      day != null && dated.isEmpty
                          ? 'Sin registro'
                          : 'Aún no hay reportes aquí',
                  message:
                      widget.forReview
                          ? 'Aquí aparecerán tus reportes cuando se sincronicen.'
                          : 'Tus próximas observaciones aparecerán en este historial.',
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
                          if (report['photo_paths'] is List &&
                              (report['photo_paths'] as List).firstOrNull
                                  is String)
                            SizedBox(
                              width: 60,
                              child: SignedPhoto(
                                (report['photo_paths'] as List).first as String,
                                height: 52,
                              ),
                            )
                          else
                            Icon(
                              Icons.description_outlined,
                              color: context.agroColors.accent,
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
                        style: TextStyle(color: context.agroColors.muted),
                      ),
                      if (widget.forReview && report['status'] == 'saved') ...[
                        smallGap,
                        _RequestReview(
                          key: ValueKey(report['id']),
                          id: stringOf(report['id']),
                          title: stringOf(report['title']),
                          reload: reload,
                        ),
                      ],
                    ],
                  ),
                ),
                gap,
              ],
              if (latest.length >= 500 && !(exhausted && loadedCrop == cropId))
                OutlinedButton(
                  onPressed:
                      loadingOlder
                          ? null
                          : () => loadOlder(
                            state,
                            cropId,
                            stringOf(all.last['id']),
                          ),
                  child: Text(
                    loadingOlder
                        ? 'Cargando…'
                        : 'Cargar observaciones anteriores',
                  ),
                ),
            ],
          );
        },
      ),
    );
  }
}

class _RequestReview extends StatefulWidget {
  const _RequestReview({
    super.key,
    required this.id,
    required this.title,
    required this.reload,
  });
  final String id;
  final String title;
  final VoidCallback reload;
  @override
  State<_RequestReview> createState() => _RequestReviewState();
}

class _RequestReviewState extends State<_RequestReview> {
  bool busy = false;
  bool sent = false;
  Future<void> request() async {
    if (busy || sent) return;
    final state = context.read<AppState>();
    final crop = state.selectedCropId;
    final epoch = state.api.sessionEpoch;
    setState(() => busy = true);
    try {
      final confirmed = await confirmAction(
        context,
        title: 'Solicitar revisión',
        message:
            '¿Quieres que un agrónomo revise el reporte «${widget.title}» de esta parcela?',
        confirm: 'Enviar solicitud',
      );
      if (!mounted ||
          !confirmed ||
          epoch != state.api.sessionEpoch ||
          crop != state.selectedCropId) {
        return;
      }
      await state.api.post('/reports/${widget.id}/request-review');
      if (!mounted ||
          epoch != state.api.sessionEpoch ||
          crop != state.selectedCropId) {
        return;
      }
      setState(() => sent = true);
      showMessage(
        context,
        'Revisión solicitada. Podrás ver la respuesta en este reporte.',
      );
      widget.reload();
    } catch (failure) {
      if (mounted) showMessage(context, errorMessage(failure));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) =>
      sent
          ? const Text('Revisión solicitada')
          : OutlinedButton(
            onPressed: busy ? null : request,
            child: Text(busy ? 'Enviando…' : 'Solicitar revisión'),
          );
}

class ReportDetailPage extends StatelessWidget {
  const ReportDetailPage({super.key, required this.id});
  final String id;
  Future<void> addPhoto(
    BuildContext context,
    Json report,
    ImageSource source,
    VoidCallback reload,
  ) async {
    final app = context.read<AppState>();
    final actor = app.userId;
    try {
      final file = await ImagePicker().pickImage(
        source: source,
        maxWidth: 1600,
        maxHeight: 1600,
        imageQuality: 77,
      );
      if (file == null || !context.mounted || app.userId != actor) return;
      final bytes = await file.readAsBytes();
      if (!context.mounted || app.userId != actor) return;
      if (bytes.length > 1800 * 1024) {
        throw Exception('Elige una foto más pequeña para guardarla en campo.');
      }
      final cropId = stringOf(report['crop_id']);
      final saved = await app.queue.save(
        path: '/crops/$cropId/reports',
        cropId: cropId,
        body: {'id': const Uuid().v4()},
        photos: [
          {'name': file.name, 'bytes': base64Encode(bytes)},
        ],
        independentPhotos: true,
        attachmentReportId: id,
      );
      if (context.mounted && app.userId == actor) {
        showMessage(
          context,
          saved.queued
              ? 'Foto pendiente de envío.'
              : 'Foto añadida a esta observación.',
        );
        if (!saved.queued) reload();
      }
    } catch (failure) {
      if (context.mounted && app.userId == actor) {
        showMessage(context, errorMessage(failure));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    return AgroPage(
      title: 'Tu observación',
      child: RemoteBody(
        load:
            () => Future.wait([
              state.downloaded('/reports/$id'),
              state.downloaded(
                '/reports/$id/guidance',
                offlineDefault: <String, dynamic>{},
              ),
              state.downloaded(
                '/reports/$id/reviews',
                offlineDefault: <dynamic>[],
              ),
            ]),
        builder: (data, reload) {
          final results = data as List;
          final report = asJson(results[0]);
          final guidance = asJson(results[1]);
          final reviews = asList(results[2]);
          final photos = (report['photo_paths'] as List? ?? []).cast<String>();
          return ListView(
            padding: fieldPagePadding,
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
                style: TextStyle(color: context.agroColors.muted),
              ),
              if (asJson(report['crop'])['name'] case final String name)
                Text(name),
              if (report['created_at'] != null)
                Text('Recibido · ${dateLabel(report['created_at'])}'),
              for (final answer in reportAnswers(report)) Text(answer),
              gap,
              for (final photo in photos) ...[SignedPhoto(photo), gap],
              if (report['status'] == 'saved' &&
                  photos.length < 6 &&
                  state.crops.any((crop) => crop['id'] == report['crop_id']))
                Wrap(
                  spacing: 8,
                  children: [
                    if (_supportsPhotoCapture)
                      TextButton.icon(
                        onPressed:
                            () => addPhoto(
                              context,
                              report,
                              ImageSource.camera,
                              reload,
                            ),
                        icon: const Icon(Icons.photo_camera_outlined),
                        label: const Text('Tomar otra foto'),
                      ),
                    TextButton.icon(
                      onPressed:
                          () => addPhoto(
                            context,
                            report,
                            ImageSource.gallery,
                            reload,
                          ),
                      icon: const Icon(Icons.photo_library_outlined),
                      label: const Text('Adjuntar al reporte'),
                    ),
                  ],
                ),
              if (stringOf(report['notes']).isNotEmpty) ...[
                Surface(child: Text(report['notes'] as String)),
                gap,
              ],
              if (state.crops.any((crop) => crop['id'] == report['crop_id']))
                OutlinedButton.icon(
                  icon: const Icon(Icons.add_a_photo_outlined),
                  label: const Text('Añadir seguimiento'),
                  onPressed: () async {
                    await pushPage(
                      context,
                      ReportFormPage(
                        kind:
                            report['kind'] == 'visit'
                                ? 'crop'
                                : stringOf(report['kind']),
                        initialTitle: 'Seguimiento de observación',
                        parentReport: report,
                      ),
                    );
                    reload();
                  },
                ),
              for (final previous in asList(guidance['antecedents']))
                ActionRow(
                  icon: Icons.history,
                  title: stringOf(previous['title']),
                  subtitle: dateLabel(previous['observed_at']),
                  onTap:
                      () => pushPage(
                        context,
                        ReportDetailPage(id: stringOf(previous['id'])),
                      ),
                ),
              for (final followup in asList(guidance['followups']))
                ActionRow(
                  icon: Icons.add_a_photo_outlined,
                  title: stringOf(followup['title']),
                  subtitle: dateLabel(followup['observed_at']),
                  onTap:
                      () => pushPage(
                        context,
                        ReportDetailPage(id: stringOf(followup['id'])),
                      ),
                ),
              OutlinedButton.icon(
                icon: const Icon(Icons.auto_awesome_outlined),
                label: const Text('Consultar orientación con IA'),
                onPressed:
                    () => pushPage(context, ReportAssistantPage(reportId: id)),
              ),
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
                            Icon(
                              Icons.arrow_forward,
                              size: 18,
                              color: context.agroColors.accent,
                            ),
                            const SizedBox(width: 9),
                            Expanded(child: Text(action.toString())),
                          ],
                        ),
                      ),
                    Text(
                      'Orientación basada en reglas de observación. No es un diagnóstico ni una receta de aplicación.',
                      style: TextStyle(
                        color: context.agroColors.muted,
                        fontSize: 12,
                      ),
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
                      Row(
                        children: [
                          Icon(
                            Icons.verified_outlined,
                            color: context.agroColors.green,
                          ),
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
                        style: TextStyle(color: context.agroColors.muted),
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
                _RequestReview(
                  id: id,
                  title: stringOf(report['title']),
                  reload: reload,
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
        padding: fieldPagePadding,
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
            context,
            'Reporte registrado',
            dateLabel(report['created_at']),
            true,
          ),
          timelineTile(
            context,
            'Revisión solicitada',
            requested ? 'Solicitud recibida' : 'Aún no solicitada',
            requested,
          ),
          timelineTile(
            context,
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

  Widget timelineTile(
    BuildContext context,
    String title,
    String subtitle,
    bool completed,
  ) => Padding(
    padding: const EdgeInsets.only(bottom: 28),
    child: Row(
      children: [
        Icon(
          completed ? Icons.check_circle : Icons.radio_button_unchecked,
          color:
              completed ? context.agroColors.green : context.agroColors.muted,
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
              Text(subtitle, style: TextStyle(color: context.agroColors.muted)),
            ],
          ),
        ),
      ],
    ),
  );
}
