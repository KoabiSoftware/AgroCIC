import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../core/api.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/ui.dart';

class CoursesPage extends StatefulWidget {
  const CoursesPage({super.key});
  @override
  State<CoursesPage> createState() => _CoursesPageState();
}

class _CoursesPageState extends State<CoursesPage> {
  @override
  Widget build(BuildContext context) {
    final api = context.read<AppState>().api;
    return AgroPage(
      title: 'Aprende a tu ritmo',
      subtitle: 'Conocimientos útiles para cuidar tus cultivos.',
      child: RemoteBody(
        load: () => api.get('/learning/courses'),
        builder: (data, reload) {
          final courses = asList(data);
          return ListView(
            padding: const EdgeInsets.all(20),
            children: [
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
                      () => pushPage(
                        context,
                        CourseDetailPage(id: course['id'] as String),
                      ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Image.asset(
                        'assets/images/${stringOf(course['image'], 'farmer.webp').split('/').last}',
                        height: 165,
                        width: double.infinity,
                        fit: BoxFit.cover,
                        errorBuilder:
                            (_, __, ___) => Image.asset(
                              'assets/images/farmer.webp',
                              height: 165,
                              width: double.infinity,
                              fit: BoxFit.cover,
                            ),
                      ),
                      Padding(
                        padding: const EdgeInsets.all(18),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              stringOf(course['title']),
                              style: Theme.of(context).textTheme.titleLarge,
                            ),
                            smallGap,
                            Text(
                              stringOf(course['description']),
                              style: const TextStyle(color: AgroColors.muted),
                            ),
                            gap,
                            const Row(
                              children: [
                                Text(
                                  'Ver contenido',
                                  style: TextStyle(
                                    color: AgroColors.orange,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                Spacer(),
                                Icon(
                                  Icons.arrow_forward,
                                  color: AgroColors.orange,
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                gap,
              ],
              const Text(
                'Tu aprendizaje se conserva entre campañas.',
                textAlign: TextAlign.center,
                style: TextStyle(color: AgroColors.muted),
              ),
            ],
          );
        },
      ),
    );
  }
}

class CourseDetailPage extends StatelessWidget {
  const CourseDetailPage({super.key, required this.id});
  final String id;
  @override
  Widget build(BuildContext context) {
    final api = context.read<AppState>().api;
    return AgroPage(
      title: 'Tu capacitación',
      child: RemoteBody(
        load:
            () => Future.wait([
              api.get('/learning/courses/$id'),
              api.get('/learning/progress'),
            ]),
        builder: (data, reload) {
          final course = asJson((data as List)[0]);
          final lessons = asList(course['lessons']);
          final completed =
              asList(data[1]).map((entry) => entry['lesson_id']).toSet();
          final done =
              lessons
                  .where((lesson) => completed.contains(lesson['id']))
                  .length;
          return ListView(
            padding: const EdgeInsets.all(20),
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(18),
                child: Image.asset(
                  'assets/images/${stringOf(course['image'], 'farmer.webp').split('/').last}',
                  height: 210,
                  fit: BoxFit.cover,
                  errorBuilder:
                      (_, __, ___) => Image.asset(
                        'assets/images/farmer.webp',
                        height: 210,
                        fit: BoxFit.cover,
                      ),
                ),
              ),
              const SizedBox(height: 24),
              Text(
                stringOf(course['title']),
                style: Theme.of(context).textTheme.headlineMedium,
              ),
              gap,
              Text(
                stringOf(course['description']),
                style: const TextStyle(color: AgroColors.muted),
              ),
              const SizedBox(height: 24),
              Text('$done de ${lessons.length} lecciones completadas'),
              smallGap,
              LinearProgressIndicator(
                value: lessons.isEmpty ? 0 : done / lessons.length,
                minHeight: 6,
                borderRadius: BorderRadius.circular(8),
              ),
              const SectionTitle('Contenido'),
              if (lessons.isEmpty)
                const Text('El equipo aún está preparando las lecciones.'),
              for (var index = 0; index < lessons.length; index++) ...[
                ActionRow(
                  icon:
                      completed.contains(lessons[index]['id'])
                          ? Icons.check_circle_outline
                          : Icons.menu_book_outlined,
                  title: '${index + 1}. ${lessons[index]['title']}',
                  subtitle:
                      completed.contains(lessons[index]['id'])
                          ? 'Completada'
                          : 'Disponible',
                  onTap: () async {
                    await pushPage(
                      context,
                      LessonPage(
                        course: course,
                        lessons: lessons,
                        index: index,
                        completed: completed,
                      ),
                    );
                    reload();
                  },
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

class LessonPage extends StatefulWidget {
  const LessonPage({
    super.key,
    required this.course,
    required this.lessons,
    required this.index,
    required this.completed,
  });
  final Json course;
  final List<Json> lessons;
  final int index;
  final Set<dynamic> completed;
  @override
  State<LessonPage> createState() => _LessonPageState();
}

class _LessonPageState extends State<LessonPage> {
  bool busy = false;
  late bool completed;
  String? error;
  Json get lesson => widget.lessons[widget.index];
  @override
  void initState() {
    super.initState();
    completed = widget.completed.contains(lesson['id']);
  }

  Future<void> markComplete() async {
    setState(() {
      busy = true;
      error = null;
    });
    final state = context.read<AppState>();
    try {
      await state.api.post('/learning/lessons/${lesson['id']}/complete');
      widget.completed.add(lesson['id']);
      await state.refresh();
      if (mounted) setState(() => completed = true);
    } catch (failure) {
      if (mounted) setState(() => error = errorMessage(failure));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => AgroPage(
    title: stringOf(widget.course['title']),
    subtitle: 'Lección ${widget.index + 1} de ${widget.lessons.length}',
    bottom: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        PrimaryButton(
          completed ? 'Lección completada' : 'Marcar como leída',
          icon: completed ? Icons.check : Icons.menu_book_outlined,
          busy: busy,
          orange: !completed,
          onPressed: completed ? null : markComplete,
        ),
        if (widget.index + 1 < widget.lessons.length)
          TextButton(
            onPressed:
                () => Navigator.of(context).pushReplacement(
                  MaterialPageRoute<void>(
                    builder:
                        (_) => LessonPage(
                          course: widget.course,
                          lessons: widget.lessons,
                          index: widget.index + 1,
                          completed: widget.completed,
                        ),
                  ),
                ),
            child: const Text('Siguiente lección →'),
          ),
      ],
    ),
    child: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Text(
          stringOf(lesson['title']),
          style: Theme.of(context).textTheme.headlineMedium,
        ),
        gap,
        for (final paragraph in stringOf(
          lesson['body'],
        ).split('\n\n').where((p) => p.trim().isNotEmpty)) ...[
          Surface(
            child: Text(
              paragraph.replaceAll(RegExp(r'^#{1,4}\s*', multiLine: true), ''),
              style: const TextStyle(fontSize: 16, height: 1.7),
            ),
          ),
          gap,
        ],
        if (error != null) ErrorPanel(error!),
        const Text(
          'Tu avance de aprendizaje es independiente de las labores realizadas en campo.',
          style: TextStyle(color: AgroColors.muted, fontSize: 12),
        ),
      ],
    ),
  );
}
