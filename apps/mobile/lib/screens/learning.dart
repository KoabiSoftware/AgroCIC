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
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    final admin =
        context.select((AppState state) => state.profile['role']) == 'admin';
    return AgroPage(
      title: 'Biblioteca y aprendizaje',
      subtitle: 'Conocimientos para tu campo',
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(fieldInset, 16, fieldInset, 0),
            child: ActionRow(
              icon: Icons.play_circle_outline,
              title: 'Capacitaciones descargadas',
              subtitle: 'Videos disponibles sin conexión',
              onTap: () => pushPage(context, const CourseDownloadsPage()),
            ),
          ),
          Expanded(
            child: RealtimeBody(
              table: 'learning_revision',
              initialData:
                  state.cachedDownload('/learning/courses') == null
                      ? null
                      : [
                        state.cachedDownload('/learning/courses'),
                        state.progress,
                      ],
              load:
                  () => Future.wait([
                    state.downloaded(
                      '/learning/courses',
                      offlineDefault: const [],
                    ),
                    state.downloaded(
                      '/progress',
                      offlineDefault: state.progress,
                    ),
                  ]),
              builder: (data, reload) {
                final courses = asList((data as List)[0]);
                final balance = asJson(data[1]);
                final coins =
                    balance['available_coins'] ?? balance['points'] ?? 0;
                final level = asJson(balance['level']);
                return ListView(
                  padding: fieldPagePadding,
                  children: [
                    ActionRow(
                      icon: Icons.download_outlined,
                      title: 'Guías descargadas',
                      onTap: () => pushPage(context, const ParcelServicePage()),
                    ),
                    const SectionTitle('Capacitaciones'),
                    Text(
                      "$coins monedas disponibles · ${stringOf(level['label'], 'Productor inicial')}",
                    ),
                    if (admin) ...[
                      ActionRow(
                        icon: Icons.edit_note,
                        title: 'Gestionar capacitaciones',
                        onTap:
                            () => pushPage(context, const TrainingAdminPage()),
                      ),
                      gap,
                    ],
                    if (courses.isEmpty)
                      const EmptyState(
                        title: 'Próximamente, más contenidos',
                        message:
                            'Los contenidos publicados por tu equipo estarán disponibles aquí.',
                        icon: Icons.school_outlined,
                      ),
                    for (final course in courses) ...[
                      Surface(
                        padding: EdgeInsets.zero,
                        onTap:
                            course['locked'] == true
                                ? null
                                : () async {
                                  await pushPage(
                                    context,
                                    CourseDetailPage(
                                      id: course['id'] as String,
                                    ),
                                  );
                                  if (context.mounted) reload();
                                },
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            LearningCover(
                              title: stringOf(course['title']),
                              url: stringOf(course['youtube_url']),
                              image: stringOf(course['image'], 'farmer.webp'),
                            ),
                            Padding(
                              padding: const EdgeInsets.all(18),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    stringOf(course['title']),
                                    style:
                                        Theme.of(context).textTheme.titleLarge,
                                  ),
                                  smallGap,
                                  TrainingDescription(
                                    text: stringOf(course['description']),
                                  ),
                                  if (course['teacher'] != null ||
                                      course['institution'] != null)
                                    Text(
                                      [
                                        course['teacher'],
                                        course['institution'],
                                      ].whereType<String>().join(' · '),
                                    ),
                                  gap,
                                  CourseRewardAction(
                                    course: course,
                                    onChange: reload,
                                    onOpen: () async {
                                      await pushPage(
                                        context,
                                        CourseDetailPage(
                                          id: stringOf(course['id']),
                                        ),
                                      );
                                      if (context.mounted) reload();
                                    },
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                      gap,
                    ],
                    Text(
                      'Tu aprendizaje se conserva entre campañas.',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: context.agroColors.muted),
                    ),
                  ],
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
