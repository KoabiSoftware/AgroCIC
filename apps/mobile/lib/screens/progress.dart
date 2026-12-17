import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/realtime_body.dart';
import '../widgets/ui.dart';
import 'course_detail.dart';
import 'course_reward.dart';
import 'learning.dart';

class ProgressTab extends StatelessWidget {
  const ProgressTab({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    const catalog = '/learning/courses';
    return RealtimeBody(
      table: 'learning_revision',
      initialData:
          app.cachedDownload(catalog) == null
              ? null
              : [app.progress, app.cachedDownload(catalog)],
      load:
          () => Future.wait([
            app.downloaded('/progress', offlineDefault: app.progress),
            app.downloaded(catalog, offlineDefault: const []),
          ]),
      builder: (data, reload) {
        final values = data as List;
        final progress = asJson(values[0]);
        final courses = asList(values[1]).where(
          (course) =>
              (course['coin_cost'] as num? ?? 0) > 0 ||
              course['redeemed'] == true,
        );
        final points = (progress['points'] as num? ?? 0).toInt();
        final coins = (progress['available_coins'] as num? ?? points).toInt();
        final level = asJson(progress['level']);
        final next = asJson(progress['next_level']);
        final floor = (level['minimum_points'] as num? ?? 0).toInt();
        final target = (next['minimum_points'] as num? ?? floor).toInt();
        final remaining = (target - points).clamp(0, target);
        final colors = context.agroColors;
        final ratio =
            target > floor
                ? ((points - floor) / (target - floor)).clamp(0.0, 1.0)
                : 1.0;
        return AppRefresh(
          child: ListView(
            padding: fieldTabPadding,
            children: [
              FieldCover(
                asset: 'hero-farm.webp',
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Nivel ${level['tier'] ?? 1}',
                                style: const TextStyle(
                                  color: Color(0xffbaf08e),
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                stringOf(level['label'], 'Productor inicial'),
                                style: const TextStyle(
                                  fontSize: 22,
                                  height: 1.17,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ],
                          ),
                        ),
                        if (target > floor) ...[
                          const SizedBox(width: 12),
                          SizedBox.square(
                            dimension: 72,
                            child: Stack(
                              fit: StackFit.expand,
                              children: [
                                CircularProgressIndicator(
                                  value: ratio,
                                  strokeWidth: 7,
                                  strokeCap: StrokeCap.round,
                                  color: const Color(0xffbaf08e),
                                  backgroundColor: Colors.white24,
                                  semanticsLabel: 'Avance al siguiente nivel',
                                ),
                                Center(
                                  child: Text(
                                    '${(ratio * 100).floor()}%',
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w800,
                                      fontSize: 16,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ],
                    ),
                    gap,
                    if (target > floor)
                      Text(
                        'Te faltan $remaining puntos para ${next['label'] ?? 'el siguiente nivel'}.',
                      )
                    else if (level['tier'] == 3)
                      const Text('Alcanzaste el nivel más alto.'),
                    TextButton.icon(
                      style: TextButton.styleFrom(
                        foregroundColor: Colors.white,
                        padding: EdgeInsets.zero,
                      ),
                      onPressed: () => showProgressHelp(context),
                      icon: const Icon(Icons.help_outline, size: 18),
                      label: const Text('¿Cómo funciona?'),
                    ),
                  ],
                ),
              ),
              smallGap,
              IntrinsicHeight(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Expanded(
                      child: _Balance(
                        label: 'Puntos acumulados',
                        value: points,
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: _Balance(
                        label: 'Monedas disponibles',
                        value: coins,
                        coins: true,
                      ),
                    ),
                  ],
                ),
              ),
              if (progress['totals'] != null) ...[
                const SectionTitle('Mi actividad'),
                Surface(
                  child: LayoutBuilder(
                    builder: (context, box) {
                      final totals = asJson(progress['totals']);
                      return Wrap(
                        spacing: 12,
                        runSpacing: 18,
                        children: [
                          for (final fact in [
                            ('plots', 'Parcelas'),
                            ('reports', 'Reportes'),
                            ('activities', 'Labores'),
                            ('lessons', 'Lecciones'),
                          ])
                            SizedBox(
                              width: (box.maxWidth - 12) / 2,
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    '${totals[fact.$1] ?? 0}',
                                    style:
                                        Theme.of(
                                          context,
                                        ).textTheme.headlineSmall,
                                  ),
                                  Text(
                                    fact.$2,
                                    style: TextStyle(color: colors.muted),
                                  ),
                                ],
                              ),
                            ),
                        ],
                      );
                    },
                  ),
                ),
              ],
              if (asList(progress['levels']).isNotEmpty)
                const SectionTitle('Niveles'),
              for (final item in asList(progress['levels'])) ...[
                Surface(
                  color:
                      item['tier'] == level['tier'] ? colors.softGreen : null,
                  child: ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: CircleAvatar(
                      backgroundColor: colors.softGreen,
                      child: Text(
                        '${item['tier']}',
                        style: TextStyle(color: colors.accent),
                      ),
                    ),
                    title: Text(stringOf(item['label'])),
                    subtitle: Text('${item['minimum_points']} puntos'),
                    trailing:
                        points >= (item['minimum_points'] as num? ?? 0)
                            ? Icon(
                              Icons.check,
                              color: colors.accent,
                              semanticLabel: 'Alcanzado',
                            )
                            : null,
                  ),
                ),
                smallGap,
              ],
              const SectionTitle('Capacitaciones para canjear'),
              if (courses.isEmpty)
                const Text(
                  'Las capacitaciones para canjear aparecerán aquí cuando se publiquen.',
                ),
              for (final course in courses) ...[
                Surface(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        stringOf(course['title']),
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      Text(stringOf(course['description'])),
                      smallGap,
                      CourseRewardAction(
                        course: course,
                        onChange: reload,
                        onOpen:
                            () => pushPage(
                              context,
                              CourseDetailPage(id: stringOf(course['id'])),
                            ),
                      ),
                    ],
                  ),
                ),
                smallGap,
              ],
              OutlinedButton(
                onPressed: () async {
                  await pushPage(context, const CoursesPage());
                  if (context.mounted) reload();
                },
                child: const Text('Ver catálogo'),
              ),
              if (asList(progress['bonuses']).isNotEmpty)
                const SectionTitle('Herramientas por nivel'),
              for (final bonus in asList(progress['bonuses'])) ...[
                ActionRow(
                  icon:
                      bonus['items'] == null
                          ? Icons.lock_outline
                          : Icons.checklist,
                  title: stringOf(bonus['title']),
                  subtitle:
                      bonus['items'] == null
                          ? 'Disponible en el nivel ${bonus['tier']}'
                          : stringOf(bonus['description']),
                  onTap:
                      bonus['items'] == null
                          ? null
                          : () => showRewardBonus(context, bonus),
                ),
                smallGap,
              ],
            ],
          ),
        );
      },
    );
  }
}

class _Balance extends StatelessWidget {
  const _Balance({
    required this.label,
    required this.value,
    this.coins = false,
  });
  final String label;
  final int value;
  final bool coins;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(12),
    decoration: BoxDecoration(
      color:
          coins ? context.agroColors.softOrange : context.agroColors.elevated,
      borderRadius: BorderRadius.circular(12),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(
          coins ? Icons.monetization_on_outlined : Icons.stars_outlined,
          color: coins ? context.agroColors.orange : context.agroColors.accent,
        ),
        smallGap,
        Text('$value', style: Theme.of(context).textTheme.headlineSmall),
        Text(label, style: Theme.of(context).textTheme.bodySmall),
      ],
    ),
  );
}

void showProgressHelp(BuildContext context) => showDialog<void>(
  context: context,
  builder:
      (dialog) => AlertDialog(
        title: const Text('¿Cómo funciona Progreso?'),
        content: const SingleChildScrollView(
          child: Text(
            '1. Gana puntos y monedas al guardar observaciones en días distintos, responder tareas recomendadas y ver capacitaciones.\n\n'
            '2. Sube de nivel y abre nuevas herramientas con tus puntos acumulados.\n\n'
            '3. Canjea tus monedas por una capacitación. Tu nivel conserva todos los puntos acumulados.\n\n'
            '4. Encuentra tus capacitaciones canjeadas en el catálogo y las herramientas en Progreso.',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialog),
            child: const Text('Cerrar'),
          ),
        ],
      ),
);

void showRewardBonus(BuildContext context, Json bonus) {
  final title = stringOf(bonus['title']);
  final text = (bonus['items'] as List)
      .asMap()
      .entries
      .map((entry) => '${entry.key + 1}. ${entry.value}')
      .join('\n\n');
  showDialog<void>(
    context: context,
    builder:
        (dialog) => AlertDialog(
          title: Text(title),
          content: SingleChildScrollView(child: SelectableText(text)),
          actions: [
            TextButton(
              onPressed: () async {
                await Clipboard.setData(ClipboardData(text: '$title\n\n$text'));
                if (dialog.mounted) Navigator.pop(dialog);
                if (context.mounted) {
                  showMessage(context, 'Herramienta copiada.');
                }
              },
              child: const Text('Copiar herramienta'),
            ),
            TextButton(
              onPressed: () => Navigator.pop(dialog),
              child: const Text('Cerrar'),
            ),
          ],
        ),
  );
}
