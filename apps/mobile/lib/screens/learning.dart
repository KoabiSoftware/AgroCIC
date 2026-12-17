import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/learning_media.dart';
import '../widgets/realtime_body.dart';
import '../widgets/ui.dart';
import 'course_detail.dart';
import 'course_reward.dart';
import 'parcel_services.dart';
import 'training_admin.dart';
import 'uploaded_course_video.dart';

class CoursesPage extends StatelessWidget {
  const CoursesPage({super.key});
  @override
  Widget build(BuildContext context) => const AgroPage(
    title: 'Capacitaciones',
    child: CoursesTab(standalone: true),
  );
}

class CoursesTab extends StatefulWidget {
  const CoursesTab({super.key, this.standalone = false});
  final bool standalone;
  @override
  State<CoursesTab> createState() => _CoursesTabState();
}

class _CoursesTabState extends State<CoursesTab> {
  bool searching = false;
  String query = '';
  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    const path = '/learning/courses';
    final cached = state.cachedDownload(path);
    final admin = state.profile['role'] == 'admin';
    return RealtimeBody(
      table: 'learning_revision',
      revision: state.learningRevision,
      initialData: cached,
      load:
          () => state.downloaded(path, offlineDefault: const {'offline': true}),
      builder: (data, reload) {
        final offline = data is Map && data['offline'] == true;
        final courses = offline ? <Json>[] : asList(data);
        void downloads() => pushPage(context, const CourseDownloadsPage());
        final results =
            query.isEmpty
                ? courses
                : courses
                    .where(
                      (course) => [
                            course['title'],
                            course['description'],
                            course['teacher'],
                            course['institution'],
                          ]
                          .whereType<String>()
                          .join(' ')
                          .toLowerCase()
                          .contains(query),
                    )
                    .toList();
        return ListView(
          padding:
              widget.standalone ? fieldPagePadding : fieldTabPadding(context),
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    widget.standalone ? 'Biblioteca' : 'Capacitaciones',
                    style: Theme.of(context).textTheme.titleLarge?.copyWith(
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
                if (courses.isNotEmpty || searching)
                  IconButton(
                    tooltip:
                        searching ? 'Cerrar búsqueda' : 'Buscar capacitaciones',
                    onPressed:
                        () => setState(() {
                          searching = !searching;
                          query = '';
                        }),
                    icon: Icon(searching ? Icons.close : Icons.search),
                  ),
                if (courses.isNotEmpty)
                  IconButton(
                    tooltip: 'Capacitaciones descargadas',
                    icon: const Icon(Icons.download_for_offline_outlined),
                    onPressed: downloads,
                  ),
              ],
            ),
            if (searching) ...[
              smallGap,
              TextField(
                autofocus: true,
                decoration: const InputDecoration(
                  hintText: 'Buscar por tema o instructor',
                  prefixIcon: Icon(Icons.search),
                ),
                onChanged:
                    (value) =>
                        setState(() => query = value.trim().toLowerCase()),
              ),
              smallGap,
            ],
            if (admin) ...[
              smallGap,
              ActionRow(
                icon: Icons.edit_note,
                title: 'Gestionar capacitaciones',
                compact: true,
                onTap: () async {
                  await pushPage(context, const TrainingAdminPage());
                  if (mounted) state.refreshLearning();
                },
              ),
              smallGap,
            ],
            if (courses.isEmpty) ...[
              smallGap,
              FieldCover(
                asset: 'cafe.webp',
                minHeight: 112,
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 235),
                  child: Text(
                    offline
                        ? 'Sin conexión al catálogo.'
                        : 'No hay capacitaciones disponibles por el momento.',
                    style: const TextStyle(
                      fontSize: 17,
                      height: 1.3,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ),
              smallGap,
              Tooltip(
                message: 'Capacitaciones descargadas',
                child: ActionRow(
                  compact: true,
                  title: 'Mis descargas',
                  subtitle: 'Ver cursos sin conexión',
                  icon: Icons.download_for_offline_outlined,
                  onTap: downloads,
                ),
              ),
            ] else ...[
              if (results.isEmpty)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 26),
                  child: Text(
                    'No encontramos cursos con esa búsqueda.',
                    textAlign: TextAlign.center,
                  ),
                ),
              for (final course in results) ...[
                smallGap,
                _CourseCard(key: ValueKey(course['id']), course: course),
              ],
            ],
            smallGap,
            ActionRow(
              icon: Icons.menu_book_outlined,
              title: 'Guías de campo',
              compact: true,
              onTap: () => pushPage(context, const ParcelServicePage()),
            ),
          ],
        );
      },
    );
  }
}

class _CourseCard extends StatelessWidget {
  const _CourseCard({super.key, required this.course});
  final Json course;
  @override
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    final locked = course['locked'] == true;
    final teacher = [
      course['teacher'],
      course['institution'],
    ].whereType<String>().where((s) => s.trim().isNotEmpty).join(' · ');
    final title = stringOf(course['title'], 'Capacitación');
    final description = stringOf(course['description']).trim();
    final colors = context.agroColors;

    Future<void> open() async {
      await pushPage(context, CourseDetailPage(id: stringOf(course['id'])));
      if (context.mounted) state.refreshLearning();
    }

    final reward = CourseRewardAction(
      compact: true,
      course: course,
      onChange: state.refreshLearning,
      onOpen: open,
    );
    return Surface(
      padding: const EdgeInsets.all(10),
      onTap: locked ? null : open,
      child: Row(
        children: [
          SizedBox(
            width: (MediaQuery.sizeOf(context).width * .28).clamp(84.0, 132.0),
            child: Stack(
              alignment: Alignment.center,
              children: [
                LearningCover(
                  title: title,
                  url: stringOf(course['youtube_url']),
                  image: stringOf(course['image'], 'farmer.webp'),
                  thumbnail: true,
                ),
                CircleAvatar(
                  radius: 15,
                  backgroundColor: const Color(0xad000000),
                  child: Icon(
                    locked
                        ? Icons.lock_outline_rounded
                        : Icons.play_arrow_rounded,
                    color: Colors.white,
                    size: locked ? 16 : 22,
                    semanticLabel: locked ? 'Bloqueada' : null,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: const TextStyle(
                    fontSize: 15,
                    height: 1.24,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                if (teacher.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    teacher,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: colors.accent,
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
                if (locked) ...[
                  const SizedBox(height: 4),
                  DefaultTextStyle.merge(
                    style: TextStyle(color: colors.muted, fontSize: 13),
                    child: reward,
                  ),
                ] else if (description.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    description,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: colors.muted,
                      fontSize: 13,
                      height: 1.3,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}
