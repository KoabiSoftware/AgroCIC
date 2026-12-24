import 'dart:async';
import 'dart:convert';

import '../core/field_images.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/app_state.dart';
import '../core/config.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/realtime_body.dart';
import '../widgets/ui.dart';
import 'reports.dart' show ReportFormPage;

Iterable<String> _guideSectionText(Json entry) => asList(
  entry['sections'],
).expand((part) => [stringOf(part['title']), stringOf(part['content'])]);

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
  final pages = PageController();
  Timer? timer;
  int index = 0;
  bool paused = false;
  @override
  void initState() {
    super.initState();
    timer = Timer.periodic(const Duration(seconds: 5), (_) {
      if (!mounted ||
          paused ||
          !pages.hasClients ||
          pages.position.isScrollingNotifier.value ||
          ModalRoute.of(context)?.isCurrent != true ||
          MediaQuery.disableAnimationsOf(context)) {
        return;
      }
      if (pages.position.maxScrollExtent > 0) move(1);
    });
  }

  void move(int direction) {
    if (!pages.hasClients) return;
    final length =
        (pages.position.maxScrollExtent / pages.position.viewportDimension)
            .round() +
        1;
    pages.animateToPage(
      (index + direction) % length,
      duration: const Duration(milliseconds: 420),
      curve: Curves.easeOutCubic,
    );
  }

  @override
  void dispose() {
    timer?.cancel();
    pages.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final e = widget.entry;
    final pictures = <ImageProvider>[
      if (e['image_bytes'] case final String data)
        MemoryImage(base64Decode(data))
      else if (e['image_url'] case final String url)
        FieldPhoto(context.read<AppState>().photos, url)
      else if (e['image'] case final String asset)
        AssetImage('assets/images/$asset'),
      if (e['gallery_bytes'] case final List offline)
        for (final data in offline.whereType<String>())
          MemoryImage(base64Decode(data))
      else if (e['gallery_urls'] case final List urls)
        for (final url in urls.whereType<String>())
          FieldPhoto(context.read<AppState>().photos, url),
    ];
    if (pictures.isEmpty) return const SizedBox.shrink();
    return AspectRatio(
      aspectRatio: 1.42,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(22),
        child: Stack(
          fit: StackFit.expand,
          children: [
            PageView.builder(
              controller: pages,
              itemCount: pictures.length,
              onPageChanged: (v) => setState(() => index = v),
              itemBuilder:
                  (context, i) => GestureDetector(
                    onTap:
                        () => showDialog<void>(
                          context: context,
                          builder:
                              (context) => Dialog.fullscreen(
                                backgroundColor: Colors.black,
                                child: Stack(
                                  fit: StackFit.expand,
                                  children: [
                                    InteractiveViewer(
                                      maxScale: 5,
                                      child: Image(
                                        image: pictures[i],
                                        fit: BoxFit.contain,
                                      ),
                                    ),
                                    const SafeArea(
                                      child: Align(
                                        alignment: Alignment.topRight,
                                        child: CloseButton(color: Colors.white),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                        ),
                    child: Image(
                      image: pictures[i],
                      fit: BoxFit.cover,
                      semanticLabel: "Foto ${i + 1} de ${e['title']}",
                      errorBuilder:
                          (_, _, _) =>
                              const Center(child: Text('Imagen no disponible')),
                    ),
                  ),
            ),
            if (pictures.length > 1)
              Positioned(
                bottom: 10,
                left: 10,
                right: 10,
                child: Center(
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      color: Colors.black.withValues(alpha: .64),
                      borderRadius: BorderRadius.circular(28),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        IconButton(
                          tooltip: 'Anterior',
                          onPressed: () => move(-1),
                          icon: const Icon(
                            Icons.chevron_left,
                            color: Colors.white,
                          ),
                        ),
                        Text(
                          '${index + 1} / ${pictures.length}',
                          style: const TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        IconButton(
                          tooltip: 'Siguiente',
                          onPressed: () => move(1),
                          icon: const Icon(
                            Icons.chevron_right,
                            color: Colors.white,
                          ),
                        ),
                        if (!MediaQuery.disableAnimationsOf(context))
                          IconButton(
                            tooltip: paused ? 'Reproducir' : 'Pausar',
                            onPressed: () => setState(() => paused = !paused),
                            icon: Icon(
                              paused ? Icons.play_arrow : Icons.pause,
                              color: Colors.white,
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class GuideBanners extends StatelessWidget {
  const GuideBanners({super.key});

  @override
  Widget build(BuildContext context) => Column(
    children: [
      for (final item in const [
        ('pests', 'leaf-report.webp'),
        ('deficiency', 'cafe.webp'),
        ('work', 'tools.webp'),
      ])
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: FieldCover(
            asset: item.$2,
            minHeight: 70,
            onTap:
                () => pushPage(context, ParcelServicePage(category: item.$1)),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    _guideCategories[item.$1]!,
                    style: const TextStyle(
                      fontSize: 16,
                      height: 1.18,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                const CircleAvatar(
                  radius: 14,
                  backgroundColor: Color(0x660b261b),
                  child: Icon(
                    Icons.chevron_right_rounded,
                    color: Colors.white,
                    size: 22,
                  ),
                ),
              ],
            ),
          ),
        ),
    ],
  );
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
  final search = TextEditingController();
  final pendingGuides = <String>{};
  bool get activeSession =>
      app.userId == actor && app.api.sessionEpoch == sessionEpoch;

  @override
  void initState() {
    super.initState();
    app = context.read<AppState>();
    actor = app.userId;
    sessionEpoch = app.api.sessionEpoch;
    crop = app.selectedCropId;
    if (widget.category == null &&
            !widget.openSearch &&
            !widget.favoritesOnly ||
        app.guides == null) {
      unawaited(app.loadGuides());
    }
  }

  @override
  void dispose() {
    search.dispose();
    super.dispose();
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
      app.updateGuide(id, saved);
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

  List<Widget> library(List<Json> guides) {
    final libraryCategory = widget.category;
    final filter = _guideSearch(search.text.trim());
    final selected = app.crops.where((item) => item['id'] == crop).firstOrNull;
    final entries =
        guides.where((entry) {
          final category = entry['category'];
          final engagement = asJson(entry['engagement']);
          return (widget.favoritesOnly ||
                  selected == null ||
                  entry['crop_type_id'] == null ||
                  entry['crop_type_id'] == selected['crop_type_id']) &&
              (libraryCategory == null ||
                  (libraryCategory == 'pests'
                      ? ['pest', 'disease'].contains(category)
                      : category == libraryCategory)) &&
              (!widget.favoritesOnly || engagement['favorite'] == true) &&
              _guideSearch(
                '${entry['title']} ${entry['classification']} ${entry['symptoms']} ${_guideSectionText(entry).join(' ')} ${entry['body']}',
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
      if (widget.openSearch)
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
          widget.favoritesOnly
              ? 'Todavía no tienes favoritas. Toca la estrella de una ficha para guardarla.'
              : filter.isEmpty
              ? 'Aún no hay fichas para este cultivo en esta sección.'
              : 'No encontramos fichas con ese nombre.',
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
                          ? Image(
                            image: ResizeImage(
                              FieldPhoto(app.photos, entry['image_url']),
                              width: 160,
                            ),
                            gaplessPlayback: true,
                            fit: BoxFit.cover,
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
                      engagement: asJson(entry['engagement']),
                      canReport:
                          selected != null &&
                          (entry['crop_type_id'] == null ||
                              entry['crop_type_id'] ==
                                  selected['crop_type_id']),
                      onSave: (data) => saveGuide(entry, data),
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
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    if (!activeSession) return const SizedBox.shrink();
    final root =
        widget.category == null && !widget.openSearch && !widget.favoritesOnly;
    final entries = state.guides;
    return AgroPage(
      title:
          widget.favoritesOnly
              ? 'Mis favoritas'
              : widget.openSearch
              ? 'Buscar guías'
              : _guideCategories[widget.category] ?? 'Guías de campo',
      actions: [
        if (root)
          IconButton(
            tooltip: 'Buscar guías',
            icon: const Icon(Icons.search),
            onPressed:
                () => pushPage(
                  context,
                  const ParcelServicePage(openSearch: true),
                ),
          ),
        if (!widget.favoritesOnly)
          IconButton(
            tooltip: 'Ver favoritas',
            icon: Icon(Icons.star_rounded, color: context.agroColors.orange),
            onPressed:
                () => pushPage(
                  context,
                  const ParcelServicePage(favoritesOnly: true),
                ),
          ),
      ],
      child: ListView(
        padding: fieldPagePadding,
        children: [
          if (root)
            const GuideBanners()
          else if (entries != null)
            ...library(entries)
          else if (state.guideError != null)
            ErrorPanel(state.guideError!, onRetry: app.loadGuides)
          else
            const Padding(
              padding: EdgeInsets.only(top: 36),
              child: Center(child: CircularProgressIndicator()),
            ),
        ],
      ),
    );
  }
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
  });
  final Json entry;
  final Json engagement;
  final bool canReport;
  final Future<Json?> Function(Json) onSave;

  @override
  State<_GuideDetailsPage> createState() => _GuideDetailsPageState();
}

class _GuideDetailsPageState extends State<_GuideDetailsPage> {
  Json get currentEntry =>
      context
          .read<AppState>()
          .guides
          ?.where((e) => e['id'] == widget.entry['id'])
          .firstOrNull ??
      widget.entry;
  late Json engagement = widget.engagement;
  String? selectedMood;
  String opinionStatus = '';
  final comment = TextEditingController();
  Future<void> rate(String mood) async {
    if (busy) return;
    setState(() {
      busy = true;
      opinionStatus = '';
    });
    try {
      final saved = await widget.onSave({
        'emotion': mood,
        'feedback': mood == 'happy' ? '' : comment.text.trim(),
      });
      if (!mounted) return;
      if (saved == null) {
        setState(
          () => opinionStatus = 'No se pudo enviar. Inténtalo de nuevo.',
        );
        return;
      }
      setState(() {
        engagement = saved;
        selectedMood = null;
        comment.clear();
        opinionStatus =
            mood == 'happy'
                ? '¡En AgroCIC nos alegra que esta guía te haya servido!'
                : 'Gracias por contarnos. Tu comentario llegó al equipo de agronomía.';
      });
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  bool occurs = false;
  bool playing = false;
  FlutterTts? voice;

  @override
  void dispose() {
    comment.dispose();
    voice?.stop();
    super.dispose();
  }

  Future<void> listen() async {
    final entry = currentEntry;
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
        ..._guideSectionText(entry),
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
    final e = currentEntry;
    final text = [
      '🌱 ${e['title']} · AgroCIC',
      e['classification'],
      e['symptoms'],
      ..._guideSectionText(e),
      e['body'],
      e['source'],
    ].whereType<String>().where((s) => s.trim().isNotEmpty).join('\n\n');
    XFile? image;
    try {
      final bytes =
          e['image_bytes'] is String
              ? base64Decode(e['image_bytes'])
              : e['image_url'] is String
              ? await context.read<AppState>().photos.bytes(e['image_url'])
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
    final entry =
        context
            .watch<AppState>()
            .guides
            ?.where((e) => e['id'] == widget.entry['id'])
            .firstOrNull;
    if (entry == null) {
      return AgroPage(
        title: 'Guías de campo',
        child: ListView(
          padding: fieldPagePadding,
          children: const [Text('Esta ficha ya no está disponible.')],
        ),
      );
    }
    final engagement =
        entry['engagement'] == null
            ? this.engagement
            : asJson(entry['engagement']);
    final title = stringOf(entry['title']).characters.take(160).toString();
    final category = entry['category'];
    final favorite = engagement['favorite'] == true;
    final symptoms = stringOf(entry['symptoms'])
        .split('\n')
        .map((line) => line.trim().replaceFirst(RegExp(r'^[-•]\s*'), ''))
        .where((line) => line.isNotEmpty);
    return AgroPage(
      title: 'Guías de campo',
      actions: [
        IconButton(
          tooltip: favorite ? 'Quitar de favoritas' : 'Guardar en favoritas',
          icon: Icon(favorite ? Icons.star : Icons.star_border),
          onPressed:
              busy
                  ? null
                  : () => save(() => widget.onSave({'favorite': !favorite})),
        ),
      ],
      child: ListView(
        padding: fieldPagePadding,
        children: [
          Text(
            title,
            style: Theme.of(
              context,
            ).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800),
          ),
          smallGap,
          Text(
            _guideClassification(entry),
            style: Theme.of(context).textTheme.titleMedium,
          ),
          smallGap,
          GuideGallery(
            key: ValueKey((entry['gallery_urls'] as List?)?.length),
            entry: entry,
          ),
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
          for (final part in asList(entry['sections'])) ...[
            gap,
            SectionTitle(stringOf(part['title'])),
            Text(stringOf(part['content'])),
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
          Surface(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const SectionTitle('¿Cómo te sentiste con esta guía?'),
                Wrap(
                  alignment: WrapAlignment.spaceEvenly,
                  spacing: 6,
                  runSpacing: 8,
                  children: [
                    for (final (key, emoji, name) in [
                      ('happy', '😊', 'Feliz'),
                      ('angry', '😠', 'Enojado'),
                      ('sad', '😢', 'Triste'),
                    ])
                      Semantics(
                        selected:
                            (selectedMood ?? engagement['emotion']) == key,
                        child: TextButton(
                          style: TextButton.styleFrom(
                            backgroundColor:
                                (selectedMood ?? engagement['emotion']) == key
                                    ? Theme.of(
                                      context,
                                    ).colorScheme.primaryContainer
                                    : null,
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(18),
                            ),
                          ),
                          onPressed:
                              busy
                                  ? null
                                  : () {
                                    setState(() {
                                      selectedMood = key;
                                      opinionStatus = '';
                                    });
                                    if (key == 'happy') rate(key);
                                  },
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(emoji, style: const TextStyle(fontSize: 34)),
                              Text(name),
                            ],
                          ),
                        ),
                      ),
                  ],
                ),
                if (selectedMood == 'sad' || selectedMood == 'angry') ...[
                  smallGap,
                  const Text(
                    'Lo sentimos mucho. Cuéntanos qué pasó y cómo podríamos mejorar esta guía.',
                  ),
                  smallGap,
                  TextField(
                    controller: comment,
                    enabled: !busy,
                    maxLength: 1000,
                    maxLines: 4,
                    decoration: const InputDecoration(
                      labelText: 'Comentario para el agrónomo',
                    ),
                  ),
                  FilledButton(
                    onPressed: busy ? null : () => rate(selectedMood!),
                    child: const Text('Enviar opinión'),
                  ),
                  TextButton(
                    onPressed:
                        busy
                            ? null
                            : () => setState(() {
                              selectedMood = null;
                              opinionStatus = '';
                              comment.clear();
                            }),
                    child: const Text('Cancelar'),
                  ),
                ],
                if (opinionStatus.isNotEmpty)
                  Semantics(liveRegion: true, child: Text(opinionStatus)),
              ],
            ),
          ),
          gap,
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
            padding: fieldPagePadding,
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
