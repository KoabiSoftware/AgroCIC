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
        final results =
            courses
                .where(
                  (course) => [
                    course['title'],
                    course['description'],
                    course['teacher'],
                    course['institution'],
                  ].whereType<String>().join(' ').toLowerCase().contains(query),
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
                IconButton(
                  tooltip: 'Capacitaciones descargadas',
                  icon: const Icon(Icons.download_for_offline_outlined),
                  onPressed:
                      () => pushPage(context, const CourseDownloadsPage()),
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
                onTap: () async {
                  await pushPage(context, const TrainingAdminPage());
                  if (mounted) state.refreshLearning();
                },
              ),
              smallGap,
            ],
            if (courses.isEmpty) ...[
              gap,
              Surface(
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 24),
                  child: Column(
                    children: [
                      CircleAvatar(
                        radius: 34,
                        backgroundColor: context.agroColors.softGreen,
                        child: Icon(
                          Icons.video_library_outlined,
                          color: context.agroColors.accent,
                          size: 32,
                        ),
                      ),
                      gap,
                      Text(
                        offline
                            ? 'Sin conexión al catálogo.'
                            : 'No hay capacitaciones disponibles por el momento.',
                        textAlign: TextAlign.center,
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      smallGap,
                      Text(
                        offline
                            ? 'Puedes ver los cursos que guardaste en este dispositivo.'
                            : 'Aquí verás los nuevos cursos cuando se publiquen.',
                        textAlign: TextAlign.center,
                        style: TextStyle(color: context.agroColors.muted),
                      ),
                      gap,
                      OutlinedButton.icon(
                        onPressed:
                            () =>
                                pushPage(context, const CourseDownloadsPage()),
                        icon: const Icon(Icons.download_rounded),
                        label: const Text('Mis descargas'),
                      ),
                    ],
                  ),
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
                _CourseCard(course: course),
                gap,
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
  const _CourseCard({required this.course});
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
    final video = youtubeVideoId(stringOf(course['youtube_url'])) != null;
    Future<void> open() async {
      await pushPage(context, CourseDetailPage(id: stringOf(course['id'])));
      if (context.mounted) state.refreshLearning();
    }

    return Surface(
      padding: EdgeInsets.zero,
      onTap: locked ? null : open,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Stack(
            alignment: Alignment.center,
            children: [
              LearningCover(
                title: title,
                url: stringOf(course['youtube_url']),
                image: stringOf(course['image'], 'farmer.webp'),
              ),
              if (locked || !video)
                CircleAvatar(
                  radius: 22,
                  backgroundColor: const Color(0xb3000000),
                  child: Icon(
                    locked ? Icons.lock_outline : Icons.play_arrow_rounded,
                    color: Colors.white,
                    size: 29,
                  ),
                ),
            ],
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w800,
                  ),
                ),
                if (teacher.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    teacher,
                    style: TextStyle(
                      color: context.agroColors.muted,
                      fontSize: 13,
                    ),
                  ),
                ],
                if (stringOf(course['description']).trim().isNotEmpty) ...[
                  smallGap,
                  TrainingDescription(text: stringOf(course['description'])),
                ],
                if (locked) ...[
                  smallGap,
                  CourseRewardAction(
                    course: course,
                    onChange: state.refreshLearning,
                    onOpen: open,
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
