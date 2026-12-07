import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../core/api.dart';
import '../core/app_state.dart';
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
  late String? _resource = widget.row?['cover_resource_id'] as String?;
  late String? _level = widget.row?['required_level_id'] as String?;
  late bool _published = widget.row?['published'] == true;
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
    ]) {
      field.dispose();
    }
    super.dispose();
  }

  Future<void> save() async {
    if (_saving || !_key.currentState!.validate()) return;
    final api = context.read<AppState>().api;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final id = widget.row?['id'];
      final payload = {
        'title': _title.text.trim(),
        'slug': _slug.text.trim(),
        'description': _description.text.trim(),
        'youtube_url': _url.text.trim().isEmpty ? null : _url.text.trim(),
        'teacher': _teacher.text.trim().isEmpty ? null : _teacher.text.trim(),
        'institution':
            _institution.text.trim().isEmpty ? null : _institution.text.trim(),
        'cover_resource_id': _resource,
        'required_level_id': _level,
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
      if (mounted) setState(() => _saving = false);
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
            TextFormField(
              controller: _url,
              decoration: const InputDecoration(labelText: 'Enlace de YouTube'),
              keyboardType: TextInputType.url,
              validator:
                  (text) =>
                      text!.trim().isNotEmpty && youtubeVideoId(text) == null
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
