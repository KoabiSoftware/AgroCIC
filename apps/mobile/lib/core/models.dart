typedef Json = Map<String, dynamic>;

Json asJson(dynamic value) =>
    value is Map ? Map<String, dynamic>.from(value) : <String, dynamic>{};
List<Json> asList(dynamic value) =>
    value is List ? value.map(asJson).toList() : <Json>[];
String stringOf(dynamic value, [String fallback = '']) =>
    value == null ? fallback : value.toString();

const stageLabels = {
  'unknown': 'Por confirmar',
  'nursery': 'Vivero',
  'growing': 'Crecimiento',
  'productive': 'Producción',
  'harvest': 'Cosecha',
};
const statusLabels = {
  'pending': 'Pendiente',
  'partial': 'Parcial',
  'completed': 'Completada',
  'skipped': 'No realizada',
  'saved': 'Registrado',
  'review_requested': 'Revisión solicitada',
  'in_review': 'En revisión',
  'reviewed': 'Revisado',
  'closed': 'Cerrado',
  'draft': 'Borrador',
  'approved': 'Aprobado',
  'changes_requested': 'Requiere cambios',
};
const categoryLabels = {
  'observation': 'Observación',
  'fertilization': 'Fertilización',
  'maintenance': 'Mantenimiento',
  'harvest': 'Cosecha',
  'other': 'Otra labor',
};
String dateLabel(dynamic value) {
  final date = DateTime.tryParse(stringOf(value));
  if (date == null) return 'Sin fecha';
  final local = date.toLocal();
  const months = [
    'ene',
    'feb',
    'mar',
    'abr',
    'may',
    'jun',
    'jul',
    'ago',
    'sep',
    'oct',
    'nov',
    'dic',
  ];
  return '${local.day} ${months[local.month - 1]} ${local.year}';
}

String cropTitle(Json crop) =>
    '${asJson(crop['crop_type'])['name'] ?? 'Cultivo'} · ${crop['name'] ?? ''}';
String cropImage(Json crop) {
  final type = asJson(crop['crop_type']);
  final image = stringOf(type['image']);
  if (image.endsWith('.webp')) return image.split('/').last;
  return switch (type['slug']) {
    'cacao' => 'cacao.webp',
    'cafe' => 'cafe.webp',
    'maiz' => 'maiz.webp',
    _ => 'field-aerial.webp',
  };
}

class SavedRecord {
  final String id;
  final bool queued;
  const SavedRecord(this.id, {this.queued = false});
}
