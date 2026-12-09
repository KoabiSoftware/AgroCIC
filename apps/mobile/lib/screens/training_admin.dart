import 'dart:io';

import 'package:dio/dio.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../core/api.dart';
import '../core/app_state.dart';
import '../core/course_video_downloads.dart';
import '../core/models.dart';
import '../widgets/learning_media.dart';
import '../widgets/realtime_body.dart';
import '../widgets/ui.dart';

class TrainingAdminPage extends StatelessWidget {
  const TrainingAdminPage({super.key});

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    return AgroPage(
      title: 'Gestionar capacitaciones',
      child:
          state.profile['role'] != 'admin'
              ? const Center(
                child: Text(
                  'Solo administración puede gestionar capacitaciones.',
                ),
              )
              : RealtimeBody(
                table: 'learning_revision',
                load:
                    () => Future.wait([
                      state.api.get('/admin/courses'),
                      state.api.get('/admin/course-resources'),
                      state.api.get('/admin/rewards/levels'),
                    ]),
                builder: (data, reload) {
                  final items = asList((data as List)[0]);
                  final resources = asList(data[1]);
                  final levels = asList(data[2]);
                  Future<void> edit([Json? row]) async {
                    final changed = await Navigator.of(context).push<bool>(
                      MaterialPageRoute(
                        builder:
                            (_) => _TrainingEditor(
                              row: row,
                              resources: resources,
                              levels: levels,
                            ),
                      ),
                    );
                    if (changed == true && context.mounted) reload();
                  }

                  return ListView(
                    padding: const EdgeInsets.all(20),
                    children: [
                      PrimaryButton(
                        'Agregar capacitación',
                        icon: Icons.add,
                        onPressed: edit,
                      ),
                      gap,
                      for (final row in items) ...[
                        Surface(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              LearningCover(
                                title: stringOf(row['title']),
                                url: stringOf(row['youtube_url']),
                                image: stringOf(row['image'], 'farmer.webp'),
                                playable: true,
                              ),
                              gap,
                              SectionTitle(stringOf(row['title'])),
                              TrainingDescription(
                                text: stringOf(row['description']),
                              ),
                              Row(
                                children: [
                                  IconButton(
                                    tooltip: 'Editar',
                                    icon: const Icon(Icons.edit_outlined),
                                    onPressed: () => edit(row),
                                  ),
                                  IconButton(
                                    tooltip: 'Eliminar',
                                    icon: const Icon(Icons.delete_outline),
                                    onPressed: () async {
                                      final confirmed = await showDialog<bool>(
                                        context: context,
                                        builder:
                                            (dialogContext) => AlertDialog(
                                              title: const Text(
                                                'Eliminar capacitación',
                                              ),
                                              content: const Text(
                                                'Se retirará del catálogo y se conservará el historial.',
                                              ),
                                              actions: [
                                                TextButton(
                                                  onPressed:
                                                      () => Navigator.pop(
                                                        dialogContext,
                                                        false,
                                                      ),
                                                  child: const Text('Cancelar'),
                                                ),
                                                TextButton(
                                                  onPressed:
                                                      () => Navigator.pop(
                                                        dialogContext,
                                                        true,
                                                      ),
                                                  child: const Text('Eliminar'),
                                                ),
                                              ],
                                            ),
                                      );
                                      if (confirmed != true ||
                                          !context.mounted) {
                                        return;
                                      }
                                      try {
                                        await state.api.delete(
                                          '/admin/courses/${row['id']}',
                                        );
                                        if (context.mounted) reload();
                                      } catch (error) {
                                        if (context.mounted) {
                                          ScaffoldMessenger.of(
                                            context,
                                          ).showSnackBar(
                                            SnackBar(
                                              content: Text(
                                                errorMessage(error),
                                              ),
                                            ),
                                          );
                                        }
                                      }
                                    },
                                  ),
                                ],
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

class _TrainingEditor extends StatefulWidget {
  const _TrainingEditor({
    required this.row,
    required this.resources,
    required this.levels,
  });
  final Json? row;
  final List<Json> resources;
  final List<Json> levels;
  @override
  State<_TrainingEditor> createState() => _TrainingEditorState();
}

class _TrainingEditorState extends State<_TrainingEditor> {
  final _key = GlobalKey<FormState>();
  late final _title = TextEditingController(
    text: stringOf(widget.row?['title']),
  );
  late final _slug = TextEditingController(text: stringOf(widget.row?['slug']));
  late final _description = TextEditingController(
    text: stringOf(widget.row?['description']),
  );
  late final _url = TextEditingController(
    text: stringOf(widget.row?['youtube_url']),
  );
  late final _teacher = TextEditingController(
    text: stringOf(widget.row?['teacher']),
  );
  late final _institution = TextEditingController(
    text: stringOf(widget.row?['institution']),
  );
  late final _coinCost = TextEditingController(
    text: '${widget.row?['coin_cost'] ?? 0}',
  );
  late String? _resource = widget.row?['cover_resource_id'] as String?;
  late String? _level = widget.row?['required_level_id'] as String?;
  late bool _published = widget.row?['published'] == true;
  late String _videoSource =
      widget.row == null || widget.row?['video_path'] != null
          ? 'device'
          : _url.text.isEmpty
          ? 'none'
          : 'youtube';
  PlatformFile? _video;
  String? _uploadedPath;
  double? _uploadProgress;
  bool _preview = false;
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    for (final field in [
      _title,
      _slug,
      _description,
      _url,
      _teacher,
      _institution,
      _coinCost,
    ]) {
      field.dispose();
    }
    super.dispose();
  }

  Future<void> save() async {
    if (_saving || !_key.currentState!.validate()) return;
    if (_videoSource == 'device' &&
        _video == null &&
        widget.row?['video_path'] == null) {
      setState(() => _error = 'Selecciona un video MP4.');
      return;
    }
    final state = context.read<AppState>();
    final api = state.api;
    final epoch = api.sessionEpoch;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final file = _video;
      if (_videoSource == 'device' && file != null && _uploadedPath == null) {
        final ticket = asJson(
          await api.post('/admin/course-videos/upload', {'size': file.size}),
        );
        final transfer = Dio(
          BaseOptions(sendTimeout: const Duration(minutes: 6)),
        );
        try {
          await transfer.put(
            ticket['signedUrl'] as String,
            data: kIsWeb ? file.bytes : File(file.path!).openRead(),
            options: Options(
              headers: {
                'Content-Type': 'video/mp4',
                'Content-Length': file.size,
              },
            ),
            onSendProgress: (sent, total) {
              if (mounted && total > 0) {
                setState(() => _uploadProgress = sent / total);
              }
            },
          );
        } finally {
          transfer.close();
        }
        _uploadedPath = ticket['path'] as String;
      }
      if (!mounted || api.sessionEpoch != epoch) return;
      final id = widget.row?['id'];
      final payload = {
        'title': _title.text.trim(),
        'slug': _slug.text.trim(),
        'description': _description.text.trim(),
        'youtube_url': _videoSource == 'youtube' ? _url.text.trim() : null,
        if (_videoSource != 'device') 'video_path': null,
        if (_videoSource == 'device' && _uploadedPath != null)
          'video_path': _uploadedPath,
        'teacher': _teacher.text.trim().isEmpty ? null : _teacher.text.trim(),
        'institution':
            _institution.text.trim().isEmpty ? null : _institution.text.trim(),
        'cover_resource_id': _resource,
        'required_level_id': _level,
        'coin_cost': int.parse(_coinCost.text.trim()),
        'published': _published,
      };
      if (id == null) {
        await api.post('/admin/courses', payload);
      } else {
        await api.patch('/admin/courses/$id', payload);
      }
      if (mounted) Navigator.pop(context, true);
    } catch (error) {
      if (mounted) setState(() => _error = errorMessage(error));
    } finally {
      if (mounted) {
        setState(() {
          _saving = false;
          _uploadProgress = null;
        });
      }
    }
  }

  Future<void> _selectVideo() async {
    try {
      final selection = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: ['mp4'],
        withData: kIsWeb,
      );
      final file = selection?.files.single;
      if (file == null || !mounted) return;
      if (file.size <= 0 || file.size > CourseVideoDownload.maxBytes) {
        setState(() => _error = 'Selecciona un video MP4 de hasta 50 MB.');
        return;
      }
      setState(() {
        _video = file;
        _uploadedPath = null;
        _error = null;
      });
    } catch (error) {
      if (mounted) setState(() => _error = errorMessage(error));
    }
  }

  TextFormField textField(
    String label,
    TextEditingController controller, {
    int? limit,
    bool required = false,
  }) => TextFormField(
    controller: controller,
    decoration: InputDecoration(labelText: label),
    maxLength: limit,
    validator:
        required
            ? (text) =>
                text?.trim().isNotEmpty == true ? null : 'Completa este campo.'
            : null,
  );

  @override
  Widget build(BuildContext context) {
    final selected =
        widget.resources.where((row) => row['id'] == _resource).firstOrNull;
    return AgroPage(
      title: widget.row == null ? 'Nueva capacitación' : 'Editar capacitación',
      bottom: PrimaryButton(
        'Guardar cambios',
        icon: Icons.check,
        busy: _saving,
        onPressed: save,
      ),
      child: Form(
        key: _key,
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            textField('Título', _title, limit: 160, required: true),
            textField('Identificador', _slug, limit: 80, required: true),
            textField('Descripción', _description, limit: 3000, required: true),
            textField('Docente', _teacher, limit: 160),
            textField('Institución', _institution, limit: 160),
            DropdownButtonFormField<String>(
              initialValue: _resource,
              isExpanded: true,
              decoration: const InputDecoration(
                labelText: 'Fotografía de portada',
              ),
              items: [
                const DropdownMenuItem(
                  value: null,
                  child: Text('Portada actual'),
                ),
                for (final row in widget.resources)
                  DropdownMenuItem(
                    value: stringOf(row['id']),
                    child: Text(stringOf(row['name'])),
                  ),
              ],
              onChanged: (value) => setState(() => _resource = value),
            ),
            gap,
            LearningCover(
              title: 'Vista previa de portada',
              image: stringOf(
                selected?['url'] ?? widget.row?['image'],
                'farmer.webp',
              ),
            ),
            DropdownButtonFormField<String>(
              initialValue: _level,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Nivel mínimo'),
              items: [
                const DropdownMenuItem(
                  value: null,
                  child: Text('Abierta a todos'),
                ),
                for (final row in widget.levels)
                  DropdownMenuItem(
                    value: stringOf(row['id']),
                    child: Text(stringOf(row['label'])),
                  ),
              ],
              onChanged: (value) => setState(() => _level = value),
            ),
            DropdownButtonFormField<String>(
              initialValue: _videoSource,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Origen del video'),
              items: const [
                DropdownMenuItem(
                  value: 'device',
                  child: Text('Subir desde mi dispositivo'),
                ),
                DropdownMenuItem(
                  value: 'youtube',
                  child: Text('Enlace de YouTube'),
                ),
                DropdownMenuItem(value: 'none', child: Text('Sin video')),
              ],
              onChanged:
                  _saving
                      ? null
                      : (value) => setState(() => _videoSource = value!),
            ),
            TextFormField(
              controller: _coinCost,
              decoration: const InputDecoration(
                labelText: 'Costo en monedas (0 para acceso libre)',
              ),
              keyboardType: TextInputType.number,
              validator: (value) {
                final cost = int.tryParse(value?.trim() ?? '');
                return cost == null || cost < 0 || cost > 100000
                    ? 'Indica un costo entero entre 0 y 100000.'
                    : null;
              },
            ),
            if (_videoSource == 'device') ...[
              smallGap,
              OutlinedButton.icon(
                icon: const Icon(Icons.video_file_outlined),
                label: Text(
                  widget.row?['video_path'] == null
                      ? 'Seleccionar MP4'
                      : 'Reemplazar MP4',
                ),
                onPressed: _saving ? null : _selectVideo,
              ),
              if (_video case final file?) Text(file.name),
              const Text(
                'MP4 de hasta 50 MB. Disponible para descargar y ver sin conexión.',
              ),
              if (_uploadProgress case final progress?)
                LinearProgressIndicator(
                  value: progress,
                  semanticsLabel: 'Carga del video',
                ),
            ],
            if (_videoSource == 'youtube') ...[
              TextFormField(
                controller: _url,
                decoration: const InputDecoration(
                  labelText: 'Enlace de YouTube',
                ),
                keyboardType: TextInputType.url,
                validator:
                    (text) =>
                        youtubeVideoId(text ?? '') == null
                            ? 'Ingresa un enlace válido.'
                            : null,
              ),
              TextButton(
                onPressed: () => setState(() => _preview = !_preview),
                child: Text(
                  _preview
                      ? 'Ocultar vista previa'
                      : 'Ver vista previa de la URL',
                ),
              ),
              if (_preview)
                LearningCover(
                  title: 'Vista previa del video',
                  url: _url.text,
                  playable: true,
                ),
            ],
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Publicar'),
              value: _published,
              onChanged: (value) => setState(() => _published = value),
            ),
            if (_error case final error?) ErrorPanel(error),
          ],
        ),
      ),
    );
  }
}
