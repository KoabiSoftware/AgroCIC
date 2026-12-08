import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:share_plus/share_plus.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:uuid/uuid.dart';

import '../core/api.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/realtime_body.dart';
import '../widgets/ui.dart';
import 'reports.dart' show ReportFormPage;
import 'work.dart' show ActivityFormPage, openDocumentUrl, validAmount;

enum ParcelService {
  soil('Análisis de suelo', 'soil-analyses'),
  calculation('Plan de abonamiento', 'calculations'),
  support('Soporte de la parcela', 'case/messages'),
  progress('Producción y gastos', 'production'),
  library('Biblioteca y aprendizaje', '');

  const ParcelService(this.title, this.path);
  final String title;
  final String path;
}

const _guideCategories = {
  'pests': 'Plagas y enfermedades',
  'deficiency': 'Deficiencias de nutrientes',
  'work': 'Labores del cultivo',
};

class GuideGallery extends StatefulWidget {
  const GuideGallery({super.key, required this.entry});
  final Json entry;

  @override
  State<GuideGallery> createState() => _GuideGalleryState();
}

class _GuideGalleryState extends State<GuideGallery> {
  int index = 0;

  @override
  Widget build(BuildContext context) {
    final entry = widget.entry;
    Widget remote(String url) => Image.network(
      url,
      height: 180,
      fit: BoxFit.contain,
      errorBuilder: (_, _, _) => const Text('No se pudo abrir la ilustración.'),
    );
    final images = <Widget>[
      if (entry['image_bytes'] case final String bytes)
        Image.memory(base64Decode(bytes), height: 180, fit: BoxFit.contain)
      else if (entry['image_url'] case final String url)
        remote(url)
      else if (entry['image'] case final String asset)
        Image.asset(
          'assets/images/$asset',
          height: 180,
          fit: BoxFit.contain,
          errorBuilder: (_, _, _) => const SizedBox.shrink(),
        ),
      if (entry['gallery_bytes'] case final List gallery)
        for (final bytes in gallery.whereType<String>())
          Image.memory(base64Decode(bytes), height: 180, fit: BoxFit.contain)
      else if (entry['gallery_urls'] case final List gallery)
        for (final url in gallery.whereType<String>()) remote(url),
    ];
    if (images.isEmpty) return const SizedBox.shrink();
    final current = index % images.length;
    return Column(
      children: [
        Semantics(
          label: 'Ilustración ${current + 1} de ${entry['title']}',
          child: images[current],
        ),
        if (images.length > 1)
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              IconButton(
                tooltip: 'Anterior',
                onPressed:
                    () => setState(
                      () =>
                          index = (current + images.length - 1) % images.length,
                    ),
                icon: const Icon(Icons.chevron_left),
              ),
              Text('${current + 1} de ${images.length}'),
              IconButton(
                tooltip: 'Siguiente',
                onPressed:
                    () => setState(() => index = (current + 1) % images.length),
                icon: const Icon(Icons.chevron_right),
              ),
            ],
          ),
      ],
    );
  }
}

bool _needsFertilizationMode(Json result) => asList(
  result['diagnostics'],
).any((issue) => issue['code'] == 'modality_missing');

String soilCalculationHint(Json result) {
  if (result['status'] == 'calculated') {
    return stringOf(
      result['source_message'],
      'Consulta el resultado disponible.',
    );
  }
  if (result['status'] == 'ready_to_calculate') {
    return 'Ya puedes generar el plan con los datos revisados.';
  }
  if (_needsFertilizationMode(result)) {
    return 'Abre Aplicar y elige fertilización orgánica o química.';
  }
  if (result['requires_recalculation'] == true) {
    return 'El equipo técnico debe revisar las aplicaciones que registraste.';
  }
  return 'Tu plan estará listo cuando el equipo técnico termine la revisión o configuración.';
}

class ParcelServicePage extends StatefulWidget {
  const ParcelServicePage(this.service, {super.key, this.category});
  final ParcelService service;
  final String? category;

  @override
  State<ParcelServicePage> createState() => _ParcelServicePageState();
}

class _ParcelServicePageState extends State<ParcelServicePage>
    with WidgetsBindingObserver {
  late final AppState app;
  late final String? actor;
  late final int sessionEpoch;
  late final String? crop;
  late final String endpoint;
  late Future<Json> data;
  final search = TextEditingController();
  bool busy = false;
  bool showDownloaded = false;
  bool showFavorites = false;
  late String? libraryCategory = widget.category;
  final guideEngagement = <String, Json>{};
  final pendingGuides = <String>{};
  String? sampleRequest;
  String? failure;
  RealtimeChannel? soilChannel;

  ParcelService get service => widget.service;
  String get base => '/crops/$crop';
  String get cacheKey =>
      'agrocic.download.$actor.${service.name}.${service == ParcelService.library ? 'all' : crop}';
  bool get downloadable =>
      service == ParcelService.library ||
      service == ParcelService.calculation ||
      service == ParcelService.soil;
  bool get activeSession =>
      app.userId == actor && app.api.sessionEpoch == sessionEpoch;

  @override
  void initState() {
    super.initState();
    app = context.read<AppState>();
    actor = app.userId;
    sessionEpoch = app.api.sessionEpoch;
    crop = app.selectedCropId;
    endpoint =
        service == ParcelService.library ? '/library' : '$base/${service.path}';
    data = load();
    if (actor != null &&
        (service == ParcelService.calculation ||
            service == ParcelService.soil)) {
      WidgetsBinding.instance.addObserver(this);
      if (app.client.auth.currentSession == null) return;
      soilChannel = app.client
          .channel('parcel-soil-${identityHashCode(this)}')
          .onPostgresChanges(
            event: PostgresChangeEvent.all,
            schema: 'public',
            table: 'soil_workspace_revision',
            filter: PostgresChangeFilter(
              type: PostgresChangeFilterType.eq,
              column: 'user_id',
              value: actor,
            ),
            callback: (_) => reload(),
          )
          .subscribe((status, _) {
            if (status == RealtimeSubscribeStatus.subscribed) reload();
          });
    }
  }

  void reload() {
    if (!mounted || !activeSession) return;
    final next = load();
    setState(() {
      data = next;
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) reload();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    if (soilChannel case final channel?) {
      unawaited(app.client.removeChannel(channel));
    }
    search.dispose();
    super.dispose();
  }

  Future<Json> load() async {
    if (actor == null || (crop == null && service != ParcelService.library)) {
      return {};
    }
    Future<dynamic> read(String path) {
      if (!activeSession) throw StateError('La sesión cambió.');
      return app.api.get(path);
    }

    try {
      final response = await read(endpoint);
      final result = <String, dynamic>{'response': response};
      if (service == ParcelService.calculation) {
        result['plans'] = await read('$base/plans');
        result['plan_versions'] = await read('$base/plan-versions');
        result['analyses'] = await read('$base/soil-analyses');
        result['catalog'] = await read('/commercial/catalog');
      }
      if (service == ParcelService.soil) {
        result['proposals'] = await read('$base/case/proposals');
        result['lab_drafts'] = await read('$base/laboratory-followups');
        result['samples'] = await read('$base/lab-samples');
      }
      if (service == ParcelService.support) {
        result['proposals'] = await read('$base/case/proposals');
        result['corrections'] = await read('$base/activity-corrections');
      }
      if (service == ParcelService.progress) {
        result['totals'] = await read('$base/record-totals');
        result['expenses'] = await read('$base/expenses');
        if (app.profile['modality'] == 'premium') {
          result['sales'] = await read('$base/sales');
        }
      }
      if (!activeSession) throw StateError('La sesión cambió.');
      return result;
    } catch (error) {
      if (!downloadable || !canRetryOffline(error) || !activeSession) {
        rethrow;
      }
      final saved = app.prefs.getString(cacheKey);
      if (saved == null) rethrow;
      return asJson(jsonDecode(saved));
    }
  }

  Future<void> perform(
    Future<void> Function() operation, {
    bool refresh = true,
  }) async {
    if (busy) return;
    setState(() {
      busy = true;
      failure = null;
    });
    try {
      if (!activeSession) throw StateError('La sesión cambió.');
      await operation();
      if (refresh) reload();
    } catch (error) {
      if (mounted && activeSession) {
        setState(() => failure = errorMessage(error));
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<Json?> fields(
    String title,
    Map<String, String> labels, {
    Set<String> optional = const {},
  }) {
    final form = GlobalKey<FormState>();
    final values = <String, dynamic>{};
    return showDialog<Json>(
      context: context,
      builder:
          (dialog) => AlertDialog(
            title: Text(title),
            content: Form(
              key: form,
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    for (final entry in labels.entries)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: TextFormField(
                          decoration: InputDecoration(labelText: entry.value),
                          initialValue: entry.key == 'currency' ? 'PEN' : null,
                          validator: (value) {
                            if (entry.key == 'quantity' ||
                                entry.key == 'amount') {
                              return validAmount(
                                value,
                                allowZero: entry.key == 'amount',
                              );
                            }
                            if (!optional.contains(entry.key) &&
                                (value ?? '').trim().isEmpty) {
                              return 'Completa este campo.';
                            }
                            return null;
                          },
                          onSaved: (value) {
                            final trimmed = value?.trim() ?? '';
                            if (trimmed.isNotEmpty) values[entry.key] = trimmed;
                          },
                        ),
                      ),
                  ],
                ),
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(dialog),
                child: const Text('Cancelar'),
              ),
              TextButton(
                onPressed: () {
                  if (!form.currentState!.validate()) return;
                  form.currentState!.save();
                  Navigator.pop(dialog, values);
                },
                child: const Text('Continuar'),
              ),
            ],
          ),
    );
  }

  Future<void> upload() async {
    final metadata = await fields(
      'Datos del análisis',
      {'source': 'Fuente del análisis', 'sampled_on': 'Fecha (AAAA-MM-DD)'},
      optional: {'source', 'sampled_on'},
    );
    if (metadata == null || !mounted || !activeSession) return;
    final file =
        (await FilePicker.platform.pickFiles(
          type: FileType.custom,
          allowedExtensions: ['pdf', 'jpeg', 'jpg', 'png', 'webp'],
          withData: true,
        ))?.files.single;
    if (file == null || !activeSession) return;
    if (file.bytes == null || file.size > 10 * 1024 * 1024) {
      throw StateError('Selecciona un archivo de hasta 10 MB.');
    }
    await app.api.upload(
      file.bytes!,
      file.name,
      path: endpoint,
      metadata: metadata,
    );
  }

  Future<void> download(Json snapshot) async {
    final copy =
        Map<String, dynamic>.from(snapshot)
          ..remove('analyses')
          ..remove('catalog')
          ..['downloaded_at'] = DateTime.now().toIso8601String();
    final sizeLimit = (kIsWeb ? 2 : 8) * 1024 * 1024;
    if (service == ParcelService.library) {
      final entries =
          asList(
            copy['response'],
          ).map((entry) => Map<String, dynamic>.of(entry)).toList();
      final client = Dio(
        BaseOptions(
          connectTimeout: const Duration(seconds: 10),
          receiveTimeout: const Duration(seconds: 15),
        ),
      );
      var size = 0;
      Future<String> readImage(String url) async {
        if (!activeSession) throw StateError('La sesión cambió.');
        final image = await client.get<List<int>>(
          url,
          options: Options(responseType: ResponseType.bytes),
        );
        if (image.data == null || image.data!.isEmpty) {
          throw StateError('No se pudo descargar una ilustración.');
        }
        final bytes = base64Encode(image.data!);
        size += bytes.length;
        if (size > sizeLimit) {
          throw StateError(
            'Las ilustraciones superan el espacio de guardado local.',
          );
        }
        return bytes;
      }

      try {
        for (final entry in entries) {
          final gallery = entry.remove('gallery_urls');
          if (gallery is List) {
            entry['gallery_bytes'] = [
              for (final url in gallery.whereType<String>())
                await readImage(url),
            ];
          }
          final url = entry.remove('image_url');
          if (url is! String || url.isEmpty) {
            if (entry['image_path'] != null && entry['image'] == null) {
              throw StateError(
                'No se pudo obtener la ilustración de una guía. Actualiza la biblioteca e inténtalo de nuevo.',
              );
            }
            continue;
          }
          entry['image_bytes'] = await readImage(url);
        }
      } finally {
        client.close();
      }
      copy['response'] = entries;
    }
    final encoded = jsonEncode(copy);
    if (utf8.encode(encoded).length > sizeLimit) {
      throw StateError('El contenido supera el espacio de guardado local.');
    }
    if (!activeSession) throw StateError('La sesión cambió.');
    final saved = await app.prefs.setString(cacheKey, encoded);
    if (!saved) throw StateError('No se pudo guardar en el teléfono.');
    if (mounted && activeSession) {
      showMessage(context, 'Guardado en el teléfono.');
    }
  }

  List<Widget> calculation(Json snapshot) {
    final result = asJson(snapshot['response']);
    final analyses = asList(snapshot['analyses']);
    final runs = asList(result['runs']);
    return [
      ActionRow(
        icon: Icons.pending_actions_outlined,
        title: switch (result['status']) {
          'calculated' => 'Plan disponible',
          'ready_to_calculate' => 'Tu plan está listo para generar',
          _ when _needsFertilizationMode(result) =>
            'Elige cómo vas a fertilizar',
          _ => 'Tu plan está pendiente',
        },
        subtitle: soilCalculationHint(result),
        orange: result['status'] != 'calculated',
      ),
      if (result['source'] case final Map source)
        ListTile(
          title: Text(stringOf(source['sample_code'], 'Análisis utilizado')),
          subtitle: Text(
            [
              if (source['sampled_on'] != null)
                'Muestreo ${dateLabel(source['sampled_on'])}',
              if (source['distance_km'] case final num km)
                '${km.toStringAsFixed(2)} km',
              if (source['difference_m'] case final num difference)
                '${difference.toStringAsFixed(0)} m de diferencia de altitud',
            ].join(' · '),
          ),
        ),
      if (result['own_reviewed_analysis'] != null)
        TextButton.icon(
          onPressed:
              () => pushPage(
                context,
                const ParcelServicePage(ParcelService.soil),
              ),
          icon: const Icon(Icons.description_outlined),
          label: const Text('Consultar análisis de la parcela'),
        ),
      if (result['needs_plan_review'] == true)
        const Text(
          'Cambió el método o el análisis utilizado. Guarda una solicitud para crear una revisión. El resultado anterior sigue en el historial.',
        ),
      ...soilCalculationResults(result['result']),
      const SectionTitle('Información disponible'),
      if (asList(snapshot['catalog']).isNotEmpty)
        ExpansionTile(
          title: const Text('Información comercial'),
          children: [
            for (final item in asList(snapshot['catalog']))
              ListTile(
                title: Text(
                  stringOf(
                    item['sponsored'] == true
                        ? item['name']
                        : item['composition'],
                  ),
                ),
                subtitle:
                    item['sponsored'] == true
                        ? Text('Patrocinado · ${item['composition']}')
                        : null,
                onTap:
                    item['sponsored'] == true && item['contact_url'] is String
                        ? () => openDocumentUrl(item['contact_url'] as String)
                        : null,
              ),
          ],
        ),
      if (app.crop case final crop?)
        Surface(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Parcela · ${stringOf(crop['name'])}'),
              Text('Etapa · ${stageLabels[crop['stage']] ?? 'Por confirmar'}'),
              Text('Variedad · ${stringOf(crop['variety'], 'Sin registrar')}'),
              Text('Análisis disponibles · ${analyses.length}'),
            ],
          ),
        ),
      smallGap,
      if (snapshot['downloaded_at'] == null && !_needsFertilizationMode(result))
        OutlinedButton(
          onPressed:
              busy
                  ? null
                  : () => perform(() async {
                    final selection = await showDialog<(String?, String?)>(
                      context: context,
                      builder: (dialog) {
                        String? analysisId;
                        String? parentId;
                        return StatefulBuilder(
                          builder:
                              (context, update) => AlertDialog(
                                title: const Text(
                                  'Guardar solicitud de cálculo',
                                ),
                                content: SingleChildScrollView(
                                  child: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      DropdownButtonFormField<String>(
                                        isExpanded: true,
                                        decoration: const InputDecoration(
                                          labelText: 'Análisis de la parcela',
                                        ),
                                        items: [
                                          for (final item in analyses.where(
                                            (item) =>
                                                item['review_status'] ==
                                                'validated',
                                          ))
                                            DropdownMenuItem(
                                              value: item['id'] as String,
                                              child: Text(
                                                stringOf(
                                                  item['source'],
                                                  dateLabel(item['created_at']),
                                                ),
                                                overflow: TextOverflow.ellipsis,
                                              ),
                                            ),
                                        ],
                                        onChanged:
                                            (id) =>
                                                update(() => analysisId = id),
                                      ),
                                      DropdownButtonFormField<String>(
                                        isExpanded: true,
                                        decoration: const InputDecoration(
                                          labelText: 'Solicitud anterior',
                                        ),
                                        items: [
                                          for (final item in runs)
                                            DropdownMenuItem(
                                              value: item['id'] as String,
                                              child: Text(
                                                dateLabel(item['created_at']),
                                              ),
                                            ),
                                        ],
                                        onChanged:
                                            (id) => update(() => parentId = id),
                                      ),
                                    ],
                                  ),
                                ),
                                actions: [
                                  TextButton(
                                    onPressed: () => Navigator.pop(dialog),
                                    child: const Text('Cancelar'),
                                  ),
                                  TextButton(
                                    onPressed:
                                        () => Navigator.pop(dialog, (
                                          analysisId,
                                          parentId,
                                        )),
                                    child: const Text('Guardar'),
                                  ),
                                ],
                              ),
                        );
                      },
                    );
                    if (selection == null || !activeSession) return;
                    await app.api.post(endpoint, {
                      if (selection.$1 != null) 'analysis_id': selection.$1,
                      if (selection.$2 != null) 'parent_id': selection.$2,
                    });
                  }),
          child: Text(
            result['status'] == 'ready_to_calculate'
                ? 'Generar plan de fertilización'
                : 'Nueva solicitud de cálculo',
          ),
        ),
      for (final run in runs)
        ExpansionTile(
          title: Text(
            run['status'] == 'calculated'
                ? 'Cálculo guardado'
                : 'Solicitud pendiente',
          ),
          subtitle: Text(dateLabel(run['created_at'])),
          children: [
            if (asJson(asJson(run['input_snapshot'])['method'])['version']
                case final String version)
              Text('Método · $version'),
            if (asJson(asJson(run['input_snapshot'])['source'])['sample_code']
                case final String sample)
              Text('Análisis · $sample'),
            ...soilCalculationResults(run['result']),
          ],
        ),
      const SectionTitle('Planes históricos'),
      if (asList(snapshot['plans']).isEmpty)
        const Text('Todavía no hay planes guardados.'),
      for (final plan in asList(snapshot['plans']))
        ExpansionTile(
          title: Text(
            stringOf(asJson(plan['details'])['goal'], 'Plan histórico'),
          ),
          subtitle: Text(dateLabel(plan['created_at'])),
          children: [
            Text(stringOf(plan['notes'])),
            Text(stringOf(plan['review_notes'])),
            for (final version in asList(
              snapshot['plan_versions'],
            ).where((item) => item['plan_id'] == plan['id']))
              ExpansionTile(
                title: Text('Versión · ${dateLabel(version['recorded_at'])}'),
                children: [
                  Text(stringOf(asJson(version['snapshot'])['notes'])),
                  Text(stringOf(asJson(version['snapshot'])['review_notes'])),
                ],
              ),
            if (plan['details'] != null)
              SelectableText(
                const JsonEncoder.withIndent('  ').convert(plan['details']),
              ),
          ],
        ),
    ];
  }

  List<Widget> soil(Json snapshot) {
    final analyses = asList(snapshot['response']);
    final proposals = asList(snapshot['proposals']);
    final premium = app.profile['modality'] == 'premium';
    return [
      Surface(
        color: context.agroColors.softGreen,
        child: const Text(
          'Consulta el original, la revisión y los datos disponibles de cada muestra.',
        ),
      ),
      smallGap,
      if (!premium)
        const Text(
          'Los análisis propios requieren Premium. La referencia territorial estará disponible cuando se aprueben los criterios.',
        ),
      if (premium)
        OutlinedButton(
          onPressed: busy ? null : () => perform(upload),
          child: const Text('Subir análisis en PDF o imagen'),
        ),
      if (premium)
        OutlinedButton(
          onPressed:
              busy
                  ? null
                  : () => perform(() async {
                    sampleRequest ??= const Uuid().v4();
                    await app.api.post('$base/lab-samples', {
                      'id': sampleRequest,
                    });
                    sampleRequest = null;
                  }),
          child: const Text('Generar QR de muestra'),
        ),
      for (final sample in asList(snapshot['samples']))
        ExpansionTile(
          leading: const Icon(Icons.qr_code),
          title: Text(
            'Muestra · ${sample['analysis_id'] == null ? 'Esperando resultado' : 'Resultado recibido'}',
          ),
          subtitle: SelectableText(stringOf(sample['id'])),
          children: [
            QrImageView(
              data: 'agrocic:sample:${sample['id']}',
              size: 180,
              backgroundColor: Colors.white,
            ),
            if (sample['analysis_id'] != null)
              const Text(
                'Consulta el resultado en los análisis de esta parcela.',
              ),
          ],
        ),
      OutlinedButton(
        onPressed:
            busy
                ? null
                : () => perform(() async {
                  await app.api.post('$base/laboratory-followups', {});
                }),
        child: const Text('Guardar borrador de laboratorio'),
      ),
      for (final row in asList(snapshot['lab_drafts']))
        ListTile(
          title: const Text('Seguimiento de laboratorio · Borrador'),
          subtitle: Text(dateLabel(row['created_at'])),
        ),
      if (analyses.isEmpty)
        const Text('Todavía no hay análisis de esta parcela.'),
      for (final row in analyses)
        ExpansionTile(
          leading: Icon(
            Icons.description_outlined,
            color: context.agroColors.accent,
          ),
          title: Text(
            [
              if (row['sample_code'] != null) row['sample_code'],
              stringOf(row['source'], 'Fuente sin registrar'),
            ].join(' · '),
          ),
          subtitle: Text(
            '${row['sampled_on'] ?? 'Fecha sin registrar'} · ${switch (row['review_status']) {
              'validated' => 'Datos validados',
              'draft' => 'Borrador',
              _ => 'Revisión pendiente',
            }}',
          ),
          children: [
            ...soilIssueRows(row['issues']),
            if (row['review_status'] == 'validated') ...[
              const SectionTitle('Datos validados'),
              for (final field in asList(row['validated_parameters']))
                ListTile(
                  title: Text(
                    "${field['label']} · ${field['value'] ?? 'No informado'} ${field['unit']}",
                  ),
                  subtitle: Text(stringOf(field['table'])),
                ),
              OutlinedButton(
                onPressed:
                    busy
                        ? null
                        : () => perform(() async {
                          final granting = row['reference_consent_at'] == null;
                          if (granting &&
                              !await confirmAction(
                                context,
                                title: 'Autorizar uso como referencia',
                                message:
                                    'Se podrán usar los datos validados como referencia. El archivo original seguirá siendo privado.',
                                confirm: 'Autorizar',
                              )) {
                            return;
                          }
                          await app.api.post(
                            '$base/soil-analyses/${row['id']}/consent',
                            {'consent': granting},
                          );
                        }),
                child: Text(
                  row['reference_consent_at'] == null
                      ? 'Autorizar datos como referencia'
                      : 'Retirar autorización',
                ),
              ),
            ],
            if (row['original_path'] != null)
              ListTile(
                dense: true,
                leading: Icon(
                  Icons.check_circle_outline,
                  color: context.agroColors.accent,
                ),
                title: Text('Archivo original guardado'),
              ),
            Text(switch (row['extraction_status']) {
              'extracted' => 'Texto recuperado. Requiere revisión.',
              'unreadable' =>
                'No se obtuvo texto legible. Puedes revisar el original.',
              'unavailable' => 'Extractor no disponible.',
              _ => 'Extracción pendiente.',
            }),
            for (final parameter in asList(row['extracted_parameters']))
              Text(
                '${parameter['label']} · ${parameter['value']} ${parameter['unit'] ?? ''}',
              ),
            if (row['extracted_text'] != null)
              SelectableText(stringOf(row['extracted_text'])),
            if (row['original_path'] != null &&
                snapshot['downloaded_at'] == null)
              OutlinedButton(
                onPressed:
                    busy
                        ? null
                        : () => perform(() async {
                          final url =
                              asJson(
                                    await app.api.get(
                                      '$endpoint/${row['id']}/url',
                                    ),
                                  )['signed_url']
                                  as String;
                          if (activeSession) await openDocumentUrl(url);
                        }, refresh: false),
                child: const Text('Abrir original'),
              ),
            OutlinedButton(
              onPressed:
                  busy
                      ? null
                      : () => perform(() async {
                        final correction = await fields(
                          'Propuesta de revisión',
                          {
                            'parameter': 'Parámetro',
                            'value': 'Valor original o corregido',
                            'unit': 'Unidad original',
                            'justification': 'Justificación',
                          },
                          optional: {'unit'},
                        );
                        if (correction == null || !activeSession) return;
                        final justification = correction.remove(
                          'justification',
                        );
                        await app.api.post('$base/case/proposals', {
                          'analysis_id': row['id'],
                          'kind': 'correction',
                          'justification': justification,
                          'proposed_values': correction,
                        });
                      }),
              child: const Text('Proponer corrección'),
            ),
            for (final proposal in proposals.where(
              (item) => item['analysis_id'] == row['id'],
            ))
              ListTile(
                title: Text(stringOf(proposal['justification'])),
                subtitle: const Text('Corrección pendiente'),
              ),
          ],
        ),
    ];
  }

  List<Widget> soilCalculationResults(dynamic value) => [
    for (final output in asJson(value).entries)
      ListTile(
        title: Text(output.key.replaceAll('_', ' ')),
        subtitle: Text(
          '${asJson(output.value)['value']} ${asJson(output.value)['unit']}',
        ),
      ),
  ];

  List<Widget> soilIssueRows(dynamic value) => [
    for (final issue in asList(value))
      ListTile(
        title: Text(stringOf(issue['title'])),
        subtitle: Text(
          '${issue['message']}\nResponsable · ${issue['responsible']}',
        ),
      ),
  ];

  List<Widget> support(Json snapshot) {
    final messages = asList(snapshot['response']);
    final unread =
        messages
            .where(
              (row) =>
                  row['author_id'] != actor &&
                  !asList(
                    row['receipts'],
                  ).any((receipt) => receipt['reader_id'] == actor),
            )
            .map((row) => row['id'])
            .toList();
    return [
      if (messages.isEmpty) const Text('Todavía no hay mensajes.'),
      for (final row in messages)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Align(
            alignment:
                row['author_id'] == actor
                    ? Alignment.centerRight
                    : Alignment.centerLeft,
            child: FractionallySizedBox(
              widthFactor: .9,
              child: Surface(
                color:
                    row['author_id'] == actor
                        ? context.agroColors.softGreen
                        : context.agroColors.surface,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(stringOf(row['body'])),
                    smallGap,
                    Text(
                      '${row['author_id'] == actor ? 'Tú' : switch (row['author_role']) {
                            'farmer' => 'Agricultor',
                            'agronomist' => 'Agrónomo',
                            'admin' => 'Administrador',
                            _ => 'Participante del caso',
                          }} · ${dateLabel(row['created_at'])} · ${asList(row['receipts']).any((item) => item['reader_id'] != row['author_id']) ? 'Leído' : 'Enviado'}',
                      style: TextStyle(
                        fontSize: 12,
                        color: context.agroColors.muted,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      if (unread.isNotEmpty)
        OutlinedButton(
          onPressed:
              busy
                  ? null
                  : () => perform(() async {
                    await app.api.post('$base/case/read', {'ids': unread});
                  }),
          child: const Text('Marcar como leídos'),
        ),
      if (app.profile['modality'] == 'premium')
        OutlinedButton(
          onPressed:
              busy
                  ? null
                  : () => perform(() async {
                    final message = await fields('Nuevo mensaje', {
                      'body': 'Mensaje',
                    });
                    if (message == null || !activeSession) return;
                    await app.api.post(endpoint, message);
                  }),
          child: const Text('Escribir mensaje'),
        ),
      if (app.profile['modality'] != 'premium')
        const Text(
          'Enviar mensajes de soporte requiere Premium. Tu historial se conserva.',
        ),
      const SectionTitle('Seguimiento del caso'),
      for (final item in asList(snapshot['corrections']))
        ExpansionTile(
          title: const Text('Corrección propuesta · Pendiente'),
          subtitle: Text(stringOf(item['justification'])),
          children: [
            Text(stringOf(item['technical_basis'])),
            SelectableText(
              const JsonEncoder.withIndent('  ').convert({
                'anterior': item['before_values'],
                'propuesta': item['proposed_values'],
              }),
            ),
          ],
        ),
      for (final proposal in asList(snapshot['proposals']))
        ListTile(
          title: Text(stringOf(proposal['justification'])),
          subtitle: Text(
            'Revisión pendiente · ${dateLabel(proposal['created_at'])}',
          ),
        ),
    ];
  }

  List<Widget> progress(Json snapshot) {
    final totals = asJson(snapshot['totals']);
    final production = asList(snapshot['response']);
    final premium = app.profile['modality'] == 'premium';
    return [
      const Text(
        'Totales de los registros de esta parcela por unidad y moneda.',
      ),
      if (!premium) const Text('Los indicadores económicos requieren Premium.'),
      for (final row in premium ? asList(totals['expenses']) : <Json>[])
        ListTile(
          title: Text(
            "${row['origin'] == 'fertilization'
                ? 'Fertilización'
                : row['origin'] == 'other_activity'
                ? 'Otras labores'
                : 'Gastos independientes'} · ${row['total']} ${row['currency']}${row['campaign'] == null ? '' : ' · ${row['campaign']}'}",
          ),
        ),
      for (final row in asList(totals['production']))
        ListTile(
          title: Text('Producción registrada · ${row['total']} ${row['unit']}'),
        ),
      OutlinedButton(
        onPressed:
            busy
                ? null
                : () => perform(() async {
                  final harvest = await fields(
                    'Registrar cosecha de café cereza',
                    {
                      'harvested_on': 'Fecha (AAAA-MM-DD)',
                      'quantity': 'Cantidad',
                      'unit': 'Unidad (kg o quintal)',
                      'notes': 'Notas',
                    },
                    optional: {'notes'},
                  );
                  if (harvest == null || !activeSession) return;
                  harvest['quantity'] = double.parse(
                    (harvest['quantity'] as String).replaceAll(',', '.'),
                  );
                  await app.api.post(endpoint, harvest);
                }),
        child: const Text('Registrar cosecha de café cereza'),
      ),
      OutlinedButton(
        onPressed:
            busy
                ? null
                : () => perform(() async {
                  final expense =
                      await fields('Registrar gasto independiente', {
                        'incurred_on': 'Fecha (AAAA-MM-DD)',
                        'description': 'Concepto',
                        'campaign': 'Campaña',
                        'amount': 'Importe',
                        'currency': 'Moneda',
                      });
                  if (expense == null || !activeSession) return;
                  expense['amount'] = double.parse(
                    (expense['amount'] as String).replaceAll(',', '.'),
                  );
                  expense['currency'] =
                      (expense['currency'] as String).toUpperCase();
                  await app.api.post('$base/expenses', expense);
                }),
        child: const Text('Registrar gasto independiente'),
      ),
      for (final row in asList(snapshot['expenses']))
        ListTile(
          title: Text('${row['amount']} ${row['currency']}'),
          subtitle: Text(
            "${row['incurred_on']} · ${row['description']}${row['campaign'] == null ? '' : ' · ${row['campaign']}'}",
          ),
        ),
      if (production.isEmpty)
        const Text('Todavía no hay registros de producción.'),
      for (final row in production)
        ListTile(
          title: Text('${row['quantity']} ${row['unit']}'),
          subtitle: Text('${row['harvested_on']} · ${row['notes']}'),
        ),
      if (premium) ...[
        const SectionTitle('Ventas de café cereza'),
        const Text(
          'Los indicadores de rentabilidad esperan el Excel financiero.',
        ),
        OutlinedButton(
          onPressed:
              busy
                  ? null
                  : () => perform(() async {
                    final sale = await fields('Registrar venta', {
                      'sold_on': 'Fecha (AAAA-MM-DD)',
                      'quantity': 'Cantidad',
                      'unit': 'Unidad (kg o quintal)',
                      'unit_price': 'Precio por unidad',
                      'currency': 'Moneda',
                    });
                    if (sale == null || !activeSession) return;
                    final quantity = double.tryParse(
                      sale['quantity'].toString().replaceAll(',', '.'),
                    );
                    final price = double.tryParse(
                      sale['unit_price'].toString().replaceAll(',', '.'),
                    );
                    if (quantity == null ||
                        price == null ||
                        !['kg', 'quintal'].contains(sale['unit'])) {
                      throw StateError('Revisa la cantidad, unidad y precio.');
                    }
                    await app.api.post('$base/sales', {
                      ...sale,
                      'quantity': quantity,
                      'unit_price': price,
                      'currency': sale['currency'].toString().toUpperCase(),
                    });
                  }),
          child: const Text('Registrar venta'),
        ),
        for (final row in asList(snapshot['sales']))
          ListTile(
            title: Text(
              '${row['quantity']} ${row['unit']} · ${row['unit_price']} ${row['currency']} por unidad',
            ),
            subtitle: Text(stringOf(row['sold_on'])),
          ),
      ],
    ];
  }

  Future<void> saveGuide(Json entry, Json payload) async {
    final id = stringOf(entry['id']);
    if (!activeSession || pendingGuides.contains(id)) return;
    setState(() => pendingGuides.add(id));
    try {
      final saved = asJson(
        await app.api.patch('/library/$id/engagement', payload),
      );
      if (!mounted || !activeSession) return;
      setState(() => guideEngagement[id] = saved);
      if (payload.containsKey('helpful')) {
        showMessage(context, 'Gracias por tu opinión.');
      }
    } catch (_) {
      if (mounted && activeSession) {
        showMessage(
          context,
          'No se pudo guardar. Vuelve a intentarlo cuando tengas conexión.',
        );
      }
    } finally {
      if (mounted && activeSession) setState(() => pendingGuides.remove(id));
    }
  }

  Future<void> rateGuide(Json entry) async {
    var reason = '';
    var comment = '';
    final feedback = await showDialog<String>(
      context: context,
      builder:
          (dialog) => StatefulBuilder(
            builder:
                (dialog, update) => AlertDialog(
                  title: const Text('¿En qué podemos mejorar?'),
                  content: SingleChildScrollView(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        DropdownButtonFormField<String>(
                          initialValue: reason,
                          isExpanded: true,
                          decoration: const InputDecoration(
                            labelText: 'Motivo (opcional)',
                          ),
                          items: [
                            for (final item in [
                              '',
                              'No encontré lo que buscaba',
                              'El texto no es claro',
                              'Faltan imágenes',
                              'Otro motivo',
                            ])
                              DropdownMenuItem(
                                value: item,
                                child: Text(
                                  item.isEmpty ? 'Seleccionar' : item,
                                ),
                              ),
                          ],
                          onChanged:
                              (value) => update(() => reason = value ?? ''),
                        ),
                        TextField(
                          maxLength: 900,
                          maxLines: 3,
                          decoration: const InputDecoration(
                            labelText: 'Tu comentario (opcional)',
                          ),
                          onChanged: (value) => comment = value,
                        ),
                      ],
                    ),
                  ),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.pop(dialog),
                      child: const Text('Cancelar'),
                    ),
                    FilledButton(
                      onPressed:
                          () => Navigator.pop(
                            dialog,
                            [
                              reason,
                              comment.trim(),
                            ].where((value) => value.isNotEmpty).join('\n'),
                          ),
                      child: const Text('Enviar opinión'),
                    ),
                  ],
                ),
          ),
    );
    if (feedback != null && mounted) {
      await saveGuide(entry, {'helpful': false, 'feedback': feedback});
    }
  }

  List<Widget> library(Json snapshot) {
    final saved = activeSession ? app.prefs.getString(cacheKey) : null;
    var visible = snapshot;
    if (showDownloaded) {
      try {
        visible = saved == null ? {} : asJson(jsonDecode(saved));
      } on FormatException {
        visible = {};
      }
    }
    final filter = search.text.trim().toLowerCase();
    final selected = app.crops.where((item) => item['id'] == crop).firstOrNull;
    final entries =
        asList(visible['response']).where((entry) {
          final category = entry['category'];
          final engagement =
              guideEngagement[entry['id']] ?? asJson(entry['engagement']);
          return (selected == null ||
                  entry['crop_type_id'] == null ||
                  entry['crop_type_id'] == selected['crop_type_id']) &&
              (libraryCategory == null ||
                  (libraryCategory == 'pests'
                      ? ['pest', 'disease'].contains(category)
                      : category == libraryCategory)) &&
              (!showFavorites || engagement['favorite'] == true) &&
              '${entry['title']} ${entry['symptoms']} ${entry['body']}'
                  .toLowerCase()
                  .contains(filter);
        }).toList();
    final byStage = <String, List<Json>>{};
    final activeStage = selected?['stage'];
    for (final entry in entries) {
      final stages =
          (entry['stages'] as List?)?.whereType<String>() ?? const <String>[];
      final stage =
          activeStage is String && stages.contains(activeStage)
              ? activeStage
              : stages.firstOrNull ?? '';
      byStage.putIfAbsent(stage, () => []).add(entry);
    }
    final sortedStages = <String>{
      if (activeStage is String && activeStage != 'unknown') activeStage,
      ...stageLabels.keys.where((stage) => stage != 'unknown'),
      ...byStage.keys.where((stage) => stage.isNotEmpty),
      '',
    };
    return [
      Wrap(
        spacing: 8,
        children: [
          ChoiceChip(
            label: const Text('Publicadas'),
            selected: !showDownloaded,
            onSelected: (_) => setState(() => showDownloaded = false),
          ),
          ChoiceChip(
            label: const Text('Descargadas'),
            selected: showDownloaded,
            onSelected: (_) => setState(() => showDownloaded = true),
          ),
          FilterChip(
            label: const Text('Favoritas'),
            selected: showFavorites,
            onSelected: (value) => setState(() => showFavorites = value),
          ),
        ],
      ),
      if (widget.category == null)
        Wrap(
          spacing: 8,
          children: [
            for (final category in _guideCategories.entries)
              ChoiceChip(
                label: Text(category.value),
                selected: libraryCategory == category.key,
                onSelected:
                    (selected) => setState(
                      () => libraryCategory = selected ? category.key : null,
                    ),
              ),
          ],
        ),
      smallGap,
      TextField(
        controller: search,
        onChanged: (_) => setState(() {}),
        decoration: const InputDecoration(
          labelText: 'Buscar guías',
          hintText: 'Ej. suelo, café o cosecha',
          prefixIcon: Icon(Icons.search),
        ),
      ),
      if (entries.isEmpty) ...[
        gap,
        Text(
          showDownloaded && saved == null
              ? 'Todavía no guardaste guías en este teléfono.'
              : 'No hay guías publicadas que coincidan con este filtro.',
        ),
      ],
      for (final stage in sortedStages.where(byStage.containsKey)) ...[
        SectionTitle(
          stage.isEmpty ? 'Todas las etapas' : stageLabels[stage] ?? stage,
        ),
        for (final entry in byStage[stage]!) ...[
          Surface(
            padding: EdgeInsets.zero,
            child: ExpansionTile(
              key: ValueKey(entry['id']),
              tilePadding: const EdgeInsets.symmetric(
                horizontal: 12,
                vertical: 6,
              ),
              childrenPadding: const EdgeInsets.fromLTRB(14, 0, 14, 12),
              shape: const Border(),
              collapsedShape: const Border(),
              leading: Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color:
                      ['pest', 'disease'].contains(entry['category'])
                          ? context.agroColors.softOrange
                          : context.agroColors.softGreen,
                  borderRadius: BorderRadius.circular(11),
                ),
                child: Icon(
                  switch (entry['category']) {
                    'pest' || 'disease' => Icons.pest_control_outlined,
                    'deficiency' => Icons.science_outlined,
                    'work' => Icons.agriculture_outlined,
                    _ => Icons.menu_book_outlined,
                  },
                  color:
                      ['pest', 'disease'].contains(entry['category'])
                          ? context.agroColors.orange
                          : context.agroColors.accent,
                ),
              ),
              title: Text(
                stringOf(entry['title']),
                style: Theme.of(context).textTheme.titleMedium,
              ),
              subtitle: Text(
                stringOf(entry['classification'], switch (entry['category']) {
                  'pest' => 'Plaga',
                  'disease' => 'Enfermedad',
                  'deficiency' => 'Deficiencia',
                  'work' => 'Labor',
                  _ => 'Guía técnica',
                }),
              ),
              expandedCrossAxisAlignment: CrossAxisAlignment.start,
              children: [
                GuideGallery(entry: entry),
                if (stringOf(entry['symptoms']).isNotEmpty) ...[
                  smallGap,
                  Text(
                    'Síntomas',
                    style: Theme.of(context).textTheme.titleSmall,
                  ),
                  Text(stringOf(entry['symptoms'])),
                ],
                smallGap,
                Text(stringOf(entry['body'])),
                smallGap,
                Text('Fuente: ${entry['source']}'),
                Wrap(
                  spacing: 8,
                  runSpacing: 4,
                  children: [
                    TextButton(
                      onPressed:
                          pendingGuides.contains(entry['id'])
                              ? null
                              : () => saveGuide(entry, {
                                'favorite':
                                    (guideEngagement[entry['id']] ??
                                        asJson(
                                          entry['engagement'],
                                        ))['favorite'] !=
                                    true,
                              }),
                      child: Text(
                        (guideEngagement[entry['id']] ??
                                    asJson(entry['engagement']))['favorite'] ==
                                true
                            ? 'Quitar de favoritas'
                            : 'Guardar en favoritas',
                      ),
                    ),
                    TextButton(
                      onPressed:
                          () => SharePlus.instance.share(
                            ShareParams(
                              text:
                                  '${entry['title']}\n${entry['symptoms'].toString().isEmpty ? entry['body'] : entry['symptoms']}\n${entry['source']}',
                            ),
                          ),
                      child: const Text('Compartir'),
                    ),
                    if (selected != null && entry['category'] != 'work')
                      TextButton(
                        onPressed:
                            () => pushPage(
                              context,
                              ReportFormPage(
                                kind:
                                    entry['category'] == 'deficiency'
                                        ? 'crop'
                                        : 'incident',
                                initialTitle:
                                    stringOf(
                                      entry['title'],
                                    ).characters.take(160).toString(),
                                libraryEntryId: stringOf(entry['id']),
                              ),
                            ),
                        child: const Text('Ocurre en mi parcela'),
                      ),
                    if (selected != null && entry['category'] != 'deficiency')
                      TextButton(
                        onPressed:
                            () => pushPage(
                              context,
                              ActivityFormPage(
                                draft: {
                                  'crop_id': crop,
                                  'title':
                                      stringOf(
                                        entry['title'],
                                      ).characters.take(160).toString(),
                                  'library_entry_id': entry['id'],
                                  'category': 'maintenance',
                                },
                              ),
                            ),
                        child: Text(
                          entry['category'] == 'work'
                              ? 'Registrar labor realizada'
                              : 'Registrar control realizado',
                        ),
                      ),
                  ],
                ),
                const Text('¿Te ayudó esta ficha?'),
                Wrap(
                  children: [
                    TextButton(
                      onPressed:
                          pendingGuides.contains(entry['id'])
                              ? null
                              : () => saveGuide(entry, {'helpful': true}),
                      child: const Text('Sí'),
                    ),
                    TextButton(
                      onPressed:
                          pendingGuides.contains(entry['id'])
                              ? null
                              : () => rateGuide(entry),
                      child: const Text('No'),
                    ),
                  ],
                ),
              ],
            ),
          ),
          smallGap,
        ],
      ],
    ];
  }

  @override
  Widget build(BuildContext context) => AgroPage(
    title:
        service == ParcelService.library
            ? _guideCategories[widget.category] ?? 'Descubre y reporta'
            : service.title,
    child: FutureBuilder<Json>(
      future: data,
      builder: (context, state) {
        if (!activeSession) return const SizedBox.shrink();
        if (state.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (state.hasError) {
          return ListView(
            padding: const EdgeInsets.all(20),
            children: [ErrorPanel(errorMessage(state.error!), onRetry: reload)],
          );
        }
        final snapshot = state.data ?? {};
        final downloaded = snapshot['downloaded_at'];
        final list = ListView(
          padding: const EdgeInsets.all(20),
          children: [
            if (service != ParcelService.library) const CropContext(),
            if (downloaded != null)
              Text('Datos descargados · ${dateLabel(downloaded)}'),
            if (failure != null) ErrorPanel(failure!),
            if (busy) const LinearProgressIndicator(),
            ...switch (service) {
              ParcelService.soil => soil(snapshot),
              ParcelService.calculation => calculation(snapshot),
              ParcelService.support => support(snapshot),
              ParcelService.progress => progress(snapshot),
              ParcelService.library => library(snapshot),
            },
            if (downloadable && downloaded == null)
              OutlinedButton(
                onPressed:
                    busy
                        ? null
                        : () =>
                            perform(() => download(snapshot), refresh: false),
                child: const Text('Guardar para consultar sin internet'),
              ),
            TextButton(
              onPressed: busy ? null : reload,
              child: const Text('Actualizar'),
            ),
          ],
        );
        return service == ParcelService.library
            ? Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 820),
                child: list,
              ),
            )
            : list;
      },
    ),
  );
}

class ModalityPage extends StatelessWidget {
  const ModalityPage({super.key});

  String limitLabel(Object? limit) => switch (limit) {
    1 => '1 parcela activa',
    int number => 'Hasta $number parcelas activas',
    _ => 'Cupo pendiente de configuración',
  };

  @override
  Widget build(BuildContext context) {
    final app = context.read<AppState>();
    return AgroPage(
      title: 'Modalidad de cuenta',
      child: RealtimeBody(
        table: 'plan_limits',
        load:
            () => Future.wait([
              app.api.get('/me/modality'),
              app.client.from('plan_limits').select('code,parcel_limit'),
            ]),
        builder: (value, _) {
          final response = value as List;
          final mode = asJson(response[0]);
          final limits = {
            for (final plan in asList(response[1]))
              plan['code']: plan['parcel_limit'],
          };
          final premium = mode['code'] == 'premium';
          return ListView(
            padding: const EdgeInsets.all(20),
            children: [
              SectionTitle('Tu plan · ${premium ? 'Premium' : 'Gratuito'}'),
              Text(limitLabel(limits[mode['code']])),
              if (stringOf(mode['benefits']).isNotEmpty)
                Text(stringOf(mode['benefits'])),
              const SectionTitle('Planes de AgroCIC'),
              Surface(
                child: ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text('Gratuito · ${limitLabel(limits['free'])}'),
                  subtitle: const Text(
                    'Registro de labores y observaciones, historial y capacitaciones.',
                  ),
                ),
              ),
              gap,
              Surface(
                child: ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text('Premium · ${limitLabel(limits['premium'])}'),
                  subtitle: const Text(
                    'Incluye análisis de suelo propio y soporte agronómico. Precio y contratación pendientes de confirmación.',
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
