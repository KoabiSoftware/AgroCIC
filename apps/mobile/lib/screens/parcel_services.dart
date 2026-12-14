import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../core/app_state.dart';
import '../core/config.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/realtime_body.dart';
import '../widgets/ui.dart';
import 'reports.dart' show ReportFormPage;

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
      height: 235,
      fit: BoxFit.contain,
      errorBuilder: (_, _, _) => const Text('No se pudo abrir la ilustración.'),
    );
    final images = <Widget>[
      if (entry['image_bytes'] case final String bytes)
        Image.memory(base64Decode(bytes), height: 235, fit: BoxFit.contain)
      else if (entry['image_url'] case final String url)
        remote(url)
      else if (entry['image'] case final String asset)
        Image.asset(
          'assets/images/$asset',
          height: 235,
          fit: BoxFit.contain,
          errorBuilder: (_, _, _) => const SizedBox.shrink(),
        ),
      if (entry['gallery_bytes'] case final List gallery)
        for (final bytes in gallery.whereType<String>())
          Image.memory(base64Decode(bytes), height: 235, fit: BoxFit.contain)
      else if (entry['gallery_urls'] case final List gallery)
        for (final url in gallery.whereType<String>()) remote(url),
    ];
    if (images.isEmpty) return const SizedBox.shrink();
    final current = index % images.length;
    return Column(
      children: [
        Semantics(
          label: 'Ilustración ${current + 1} de ${entry['title']}',
          child: ClipRRect(
            borderRadius: BorderRadius.circular(20),
            child: SizedBox(width: double.infinity, child: images[current]),
          ),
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

class ParcelServicePage extends StatefulWidget {
  const ParcelServicePage({
    super.key,
    this.category,
    this.openSearch = false,
    this.favoritesOnly = false,
  });
  final String? category;
  final bool openSearch;
  final bool favoritesOnly;

  @override
  State<ParcelServicePage> createState() => _ParcelServicePageState();
}

class _ParcelServicePageState extends State<ParcelServicePage> {
  late final AppState app;
  late final String? actor;
  late final int sessionEpoch;
  late final String? crop;
  late Future<Json> data;
  final search = TextEditingController();
  bool busy = false;
  bool showDownloaded = false;
  late bool showFavorites = widget.favoritesOnly;
  late bool searchOpen = widget.openSearch;
  late String? libraryCategory = widget.category;
  final guideEngagement = <String, Json>{};
  final pendingGuides = <String>{};
  String? failure;

  String get cacheKey => 'agrocic.download.$actor.library.all';
  bool get activeSession =>
      app.userId == actor && app.api.sessionEpoch == sessionEpoch;

  @override
  void initState() {
    super.initState();
    app = context.read<AppState>();
    actor = app.userId;
    sessionEpoch = app.api.sessionEpoch;
    crop = app.selectedCropId;
    data = load();
  }

  void reload() {
    if (!mounted || !activeSession) return;
    final next = load();
    setState(() {
      data = next;
    });
  }

  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  Future<Json> load() async {
    if (actor == null) {
      return {};
    }
    Future<dynamic> read(String path) {
      if (!activeSession) throw StateError('La sesión cambió.');
      return app.api.get(path);
    }

    try {
      final response = await read('/library');
      final result = <String, dynamic>{'response': response};
      if (!activeSession) throw StateError('La sesión cambió.');
      return result;
    } catch (error) {
      if (!canRetryOffline(error) || !activeSession) {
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

  Future<void> download(Json snapshot) async {
    final copy =
        Map<String, dynamic>.from(snapshot)
          ..remove('analyses')
          ..remove('catalog')
          ..['downloaded_at'] = DateTime.now().toIso8601String();
    final sizeLimit = (kIsWeb ? 2 : 8) * 1024 * 1024;
    {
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

  Future<Json?> saveGuide(Json entry, Json payload) async {
    final id = stringOf(entry['id']);
    if (!activeSession || pendingGuides.contains(id)) return null;
    setState(() => pendingGuides.add(id));
    try {
      final saved = asJson(
        await app.api.patch('/library/$id/engagement', payload),
      );
      if (!mounted || !activeSession) return null;
      setState(() => guideEngagement[id] = saved);
      if (payload.containsKey('helpful')) {
        showMessage(context, 'Gracias por tu opinión.');
      }
      return saved;
    } catch (_) {
      if (mounted && activeSession) {
        showMessage(
          context,
          'No se pudo guardar. Vuelve a intentarlo cuando tengas conexión.',
        );
      }
      return null;
    } finally {
      if (mounted && activeSession) setState(() => pendingGuides.remove(id));
    }
  }

  Future<Json?> rateGuide(Json entry) async {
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
      return saveGuide(entry, {'helpful': false, 'feedback': feedback});
    }
    return null;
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
    final filter = _guideSearch(search.text.trim());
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
              _guideSearch(
                '${entry['title']} ${entry['classification']} ${entry['symptoms']} ${entry['body']}',
              ).contains(filter);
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
      if (searchOpen)
        TextField(
          autofocus: widget.openSearch,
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
            child: ListTile(
              leading: ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: SizedBox.square(
                  dimension: 54,
                  child:
                      entry['image_bytes'] is String
                          ? Image.memory(
                            base64Decode(entry['image_bytes']),
                            fit: BoxFit.cover,
                            cacheWidth: 160,
                          )
                          : entry['image_url'] is String
                          ? Image.network(
                            entry['image_url'],
                            fit: BoxFit.cover,
                            cacheWidth: 160,
                            errorBuilder: (_, _, _) => Icon(_guideIcon(entry)),
                          )
                          : Icon(
                            _guideIcon(entry),
                            color: context.agroColors.accent,
                          ),
                ),
              ),
              title: Text(
                stringOf(entry['title']),
                style: Theme.of(context).textTheme.titleMedium,
              ),
              subtitle: Text(_guideClassification(entry)),
              trailing: const Icon(Icons.chevron_right),
              onTap:
                  () => pushPage(
                    context,
                    _GuideDetailsPage(
                      key: ValueKey(entry['id']),
                      entry: entry,
                      engagement:
                          guideEngagement[entry['id']] ??
                          asJson(entry['engagement']),
                      canReport: selected != null,
                      onSave: (data) => saveGuide(entry, data),
                      onRate: () => rateGuide(entry),
                    ),
                  ),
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
        widget.favoritesOnly
            ? 'Guías favoritas'
            : widget.openSearch
            ? 'Buscar guías'
            : _guideCategories[widget.category] ?? 'Descubre y reporta',
    actions: [
      IconButton(
        tooltip: searchOpen ? 'Cerrar búsqueda' : 'Buscar guías',
        icon: Icon(searchOpen ? Icons.close : Icons.search),
        onPressed:
            () => setState(() {
              searchOpen = !searchOpen;
              if (!searchOpen) search.clear();
            }),
      ),
    ],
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
            if (downloaded != null)
              Text('Datos descargados · ${dateLabel(downloaded)}'),
            if (failure != null) ErrorPanel(failure!),
            if (busy) const LinearProgressIndicator(),
            ...library(snapshot),
            if (downloaded == null)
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
        return Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 820),
            child: list,
          ),
        );
      },
    ),
  );
}

String _guideSearch(String value) {
  const accents = {'á': 'a', 'é': 'e', 'í': 'i', 'ó': 'o', 'ú': 'u', 'ü': 'u'};
  return value.toLowerCase().replaceAllMapped(
    RegExp('[áéíóúü]'),
    (match) => accents[match[0]]!,
  );
}

String _guideClassification(Json entry) =>
    stringOf(entry['classification']).trim().isNotEmpty
        ? stringOf(entry['classification'])
        : switch (entry['category']) {
          'pest' => 'Plaga',
          'disease' => 'Enfermedad',
          'deficiency' => 'Deficiencia',
          'work' => 'Labor del cultivo',
          _ => 'Guía técnica',
        };

IconData _guideIcon(Json entry) => switch (entry['category']) {
  'pest' || 'disease' => Icons.pest_control_outlined,
  'deficiency' => Icons.science_outlined,
  'work' => Icons.agriculture_outlined,
  _ => Icons.menu_book_outlined,
};

class _GuideDetailsPage extends StatefulWidget {
  const _GuideDetailsPage({
    super.key,
    required this.entry,
    required this.engagement,
    required this.canReport,
    required this.onSave,
    required this.onRate,
  });
  final Json entry;
  final Json engagement;
  final bool canReport;
  final Future<Json?> Function(Json) onSave;
  final Future<Json?> Function() onRate;

  @override
  State<_GuideDetailsPage> createState() => _GuideDetailsPageState();
}

class _GuideDetailsPageState extends State<_GuideDetailsPage> {
  late Json engagement = widget.engagement;
  bool occurs = false;
  bool playing = false;
  FlutterTts? voice;

  @override
  void dispose() {
    voice?.stop();
    super.dispose();
  }

  Future<void> listen() async {
    final entry = widget.entry;
    final speaker = voice ??= FlutterTts();
    void stopped() {
      if (mounted) setState(() => playing = false);
    }

    try {
      if (playing) {
        await speaker.stop();
        stopped();
        return;
      }
      setState(() => playing = true);
      speaker.setCompletionHandler(stopped);
      speaker.setCancelHandler(stopped);
      speaker.setErrorHandler((_) {
        stopped();
      });
      await speaker.setLanguage('es-PE');
      if (!mounted || !playing) return;
      final text = [
        entry['title'],
        entry['classification'],
        entry['symptoms'],
        entry['body'],
      ].whereType<String>().join('. ');
      if (await speaker.speak(text) != 1) stopped();
    } catch (_) {
      stopped();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('No se pudo iniciar la lectura.')),
        );
      }
    }
  }

  Future<void> shareGuide() async {
    final e = widget.entry;
    final text = [
      '🌱 ${e['title']} · AgroCIC',
      e['classification'],
      e['symptoms'],
      e['body'],
      e['source'],
    ].whereType<String>().where((s) => s.trim().isNotEmpty).join('\n\n');
    XFile? image;
    try {
      final bytes =
          e['image_bytes'] is String
              ? base64Decode(e['image_bytes'])
              : e['image_url'] is String
              ? (await Dio(
                BaseOptions(
                  connectTimeout: const Duration(seconds: 5),
                  receiveTimeout: const Duration(seconds: 5),
                ),
              ).get<List<int>>(
                e['image_url'],
                options: Options(responseType: ResponseType.bytes),
              )).data
              : null;
      if (bytes != null && bytes.isNotEmpty) {
        image = XFile.fromData(
          Uint8List.fromList(bytes),
          mimeType: 'image/webp',
          name: 'AgroCIC.webp',
        );
      }
    } catch (_) {
      /* The text is also shareable without the cover. */
    }
    if (!mounted) return;
    try {
      await SharePlus.instance.share(
        ShareParams(text: text, files: image == null ? null : [image]),
      );
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('No se pudo compartir la guía.')),
        );
      }
    }
  }

  bool busy = false;

  Future<void> save(Future<Json?> Function() operation) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      final updated = await operation();
      if (mounted && updated != null) setState(() => engagement = updated);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final entry = widget.entry;
    final title = stringOf(entry['title']).characters.take(160).toString();
    final category = entry['category'];
    final favorite = engagement['favorite'] == true;
    final symptoms = stringOf(entry['symptoms'])
        .split('\n')
        .map((line) => line.trim().replaceFirst(RegExp(r'^[-•]\s*'), ''))
        .where((line) => line.isNotEmpty);
    return AgroPage(
      title: title,
      actions: [
        IconButton(
          tooltip: favorite ? 'Quitar de favoritas' : 'Guardar en favoritas',
          icon: Icon(favorite ? Icons.star : Icons.star_border),
          onPressed:
              busy
                  ? null
                  : () => save(() => widget.onSave({'favorite': !favorite})),
        ),
        IconButton(
          tooltip: 'Compartir guía',
          icon: const Icon(Icons.share_outlined),
          onPressed: shareGuide,
        ),
      ],
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Text(
            _guideClassification(entry),
            style: Theme.of(context).textTheme.titleMedium,
          ),
          smallGap,
          GuideGallery(entry: entry),
          smallGap,
          Wrap(
            spacing: 8,
            children: [
              TextButton.icon(
                onPressed: listen,
                icon: Icon(
                  playing
                      ? Icons.stop_circle_outlined
                      : Icons.volume_up_outlined,
                ),
                label: Text(playing ? 'Detener' : 'Escuchar'),
              ),
              TextButton.icon(
                onPressed: shareGuide,
                icon: const Icon(Icons.share_outlined),
                label: const Text('Compartir'),
              ),
            ],
          ),
          if (widget.canReport && category != 'work')
            Surface(
              child: Column(
                children: [
                  SwitchListTile.adaptive(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Ocurre en mi parcela'),
                    subtitle: Text(
                      occurs
                          ? 'Confirma el reporte para guardarlo en tu historial.'
                          : 'Abre un reporte con esta guía.',
                    ),
                    value: occurs,
                    onChanged: (v) => setState(() => occurs = v),
                  ),
                  if (occurs)
                    PrimaryButton(
                      'Completar reporte',
                      orange: false,
                      onPressed: () {
                        voice?.stop();
                        pushPage(
                          context,
                          ReportFormPage(
                            kind:
                                category == 'deficiency' ? 'crop' : 'incident',
                            initialTitle: title,
                            libraryEntryId: stringOf(entry['id']),
                          ),
                        );
                      },
                    ),
                ],
              ),
            ),
          if (symptoms.isNotEmpty) ...[
            gap,
            SectionTitle(category == 'work' ? 'Pasos de la labor' : 'Síntomas'),
            for (final symptom in symptoms)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Text('• $symptom'),
              ),
          ],
          gap,
          Text(stringOf(entry['body'])),
          if (stringOf(entry['source']).isNotEmpty) ...[
            smallGap,
            ExpansionTile(
              tilePadding: EdgeInsets.zero,
              title: const Text('Fuentes y créditos'),
              children: [SelectableText(stringOf(entry['source']))],
            ),
          ],
          gap,
          const Text('¿Te ayudó esta ficha?'),
          Wrap(
            children: [
              TextButton(
                onPressed:
                    busy
                        ? null
                        : () => save(() => widget.onSave({'helpful': true})),
                child: const Text('Sí'),
              ),
              TextButton(
                onPressed: busy ? null : () => save(widget.onRate),
                child: const Text('No'),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class ModalityPage extends StatelessWidget {
  const ModalityPage({super.key});

  String limitLabel(Object? limit) => switch (limit) {
    1 => '1 parcela activa',
    int number => 'Hasta $number parcelas activas',
    _ => 'Cupo pendiente de configuración',
  };

  String priceLabel(String code, Json? offer) {
    final price = offer?['price'];
    if (price is! num) return code == 'free' ? 'S/ 0' : 'Precio por publicar';
    if (price == 0) return 'S/ 0';
    final period = switch (offer?['periodicity']) {
      'monthly' => ' al mes',
      'yearly' => ' al año',
      'one_time' => ' · pago único',
      _ => '',
    };
    return 'S/ ${price.toStringAsFixed(2)}$period';
  }

  Future<void> openPremium(BuildContext context) async {
    final uri = Uri.parse(
      AppConfig.apiUrl,
    ).resolve('/planes/premium?desde=cuenta');
    try {
      if (await launchUrl(uri, mode: LaunchMode.externalApplication)) return;
    } catch (_) {
      // Some devices do not have a registered browser.
    }
    if (context.mounted) {
      showMessage(context, 'No se pudo abrir la página de Premium.');
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = context.read<AppState>();
    return AgroPage(
      title: 'Planes de AgroCIC',
      child: RealtimeBody(
        table: 'plan_limits',
        load:
            () => Future.wait([
              app.api.get('/me/modality'),
              app.client.from('plan_limits').select('code,parcel_limit'),
              app.client.rpc('list_published_account_offers'),
            ]),
        builder: (value, _) {
          final response = value as List;
          final mode = asJson(response[0]);
          final limits = {
            for (final plan in asList(response[1]))
              plan['code']: plan['parcel_limit'],
          };
          final offers = {
            for (final offer in asList(response[2]))
              if (offer['archived'] != true) offer['slug']: offer,
          };
          final current = mode['code'];
          Widget planCard(String code) {
            final offer = offers[code];
            final active = current == code;
            final premium = code == 'premium';
            final title = stringOf(
              offer?['name'],
              premium ? 'Premium' : 'Gratuito',
            );
            final benefits =
                (offer?['benefits'] as List?)?.whereType<String>() ??
                (premium
                    ? ['Todo lo del plan Gratuito', 'Soporte agronómico']
                    : [
                      'Registro de observaciones',
                      'Historial y capacitaciones',
                    ]);
            return Surface(
              color: active ? context.agroColors.softGreen : null,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Wrap(
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 8,
                    children: [
                      Text(
                        title,
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                      if (active) const Chip(label: Text('Plan actual')),
                    ],
                  ),
                  Text(
                    priceLabel(code, offer),
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  Text(
                    limitLabel(
                      (active ? null : offer?['parcel_limit']) ?? limits[code],
                    ),
                  ),
                  smallGap,
                  for (final benefit in benefits)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 3),
                      child: Row(
                        children: [
                          Icon(
                            Icons.check,
                            size: 18,
                            color: context.agroColors.accent,
                          ),
                          const SizedBox(width: 8),
                          Expanded(child: Text(benefit)),
                        ],
                      ),
                    ),
                  if (premium && !active) ...[
                    smallGap,
                    FilledButton(
                      onPressed: () => openPremium(context),
                      child: const Text('Obtener'),
                    ),
                  ],
                ],
              ),
            );
          }

          return ListView(
            padding: const EdgeInsets.all(20),
            children: [
              ResponsiveSections(
                first: [planCard('free')],
                second: [planCard('premium')],
              ),
            ],
          );
        },
      ),
    );
  }
}
