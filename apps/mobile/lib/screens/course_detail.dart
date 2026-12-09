import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:youtube_player_iframe/youtube_player_iframe.dart';

import '../core/api.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../widgets/learning_media.dart';
import '../widgets/realtime_body.dart';
import '../widgets/ui.dart';
import 'uploaded_course_video.dart';

class CourseDetailPage extends StatelessWidget {
  const CourseDetailPage({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context) {
    final api = context.read<AppState>().api;
    return AgroPage(
      title: 'Tu capacitación',
      child: RealtimeBody(
        table: 'learning_revision',
        load: () => api.get('/learning/courses/$id'),
        builder: (data, reload) {
          final row = asJson(data);
          final url = stringOf(row['youtube_url']);
          final watch = asJson(row['watch']);
          return ListView(
            padding: const EdgeInsets.all(20),
            children: [
              SectionTitle(stringOf(row['title'])),
              if (row['video_path'] case final String source)
                UploadedCourseVideo(
                  key: ValueKey(source),
                  id: id,
                  source: source,
                  title: stringOf(row['title']),
                  finished: watch['finished_at'] != null,
                  marked: watch['marked_at'] != null,
                )
              else if (youtubeVideoId(url) != null)
                _CourseVideo(
                  key: ValueKey(url),
                  course: id,
                  url: url,
                  finished: watch['finished_at'] != null,
                  marked: watch['marked_at'] != null,
                )
              else
                LearningCover(
                  title: stringOf(row['title']),
                  image: stringOf(row['image'], 'farmer.webp'),
                ),
              gap,
              TrainingDescription(text: stringOf(row['description'])),
              for (final lesson in asList(row['lessons'])) ...[
                SectionTitle(stringOf(lesson['title'])),
                SelectableText(stringOf(lesson['body'])),
              ],
            ],
          );
        },
      ),
    );
  }
}

class _CourseVideo extends StatefulWidget {
  const _CourseVideo({
    super.key,
    required this.course,
    required this.url,
    required this.finished,
    required this.marked,
  });
  final String course;
  final String url;
  final bool finished;
  final bool marked;

  @override
  State<_CourseVideo> createState() => _CourseVideoState();
}

class _CourseVideoState extends State<_CourseVideo> {
  YoutubePlayerController? _player;
  StreamSubscription<YoutubePlayerValue>? _subscription;
  Timer? _timer;
  PlayerState? _state;
  late bool _finished = widget.finished;
  late bool _marked = widget.marked;
  bool _sending = false;
  bool _pendingEnd = false;
  bool _saving = false;
  String? _message;

  void _play() {
    final player = YoutubePlayerController.fromVideoId(
      videoId: youtubeVideoId(widget.url)!,
      autoPlay: true,
      params: const YoutubePlayerParams(showFullscreenButton: true),
    );
    _subscription = player.listen((value) {
      if (!mounted) return;
      if (value.hasError) {
        setState(
          () =>
              _message =
                  'Este video no está disponible en AgroCIC. Consulta al administrador.',
        );
      }
      if (_state == value.playerState) return;
      _state = value.playerState;
      if (_state == PlayerState.playing || _state == PlayerState.ended) {
        unawaited(_record(ended: _state == PlayerState.ended));
      }
    });
    _timer = Timer.periodic(const Duration(milliseconds: 2500), (_) {
      if (_state == PlayerState.playing) unawaited(_record());
    });
    setState(() => _player = player);
  }

  Future<void> _record({bool ended = false}) async {
    final player = _player;
    if (!mounted || player == null || _finished) return;
    if (_sending) {
      _pendingEnd |= ended;
      return;
    }
    _sending = true;
    final api = context.read<AppState>().api;
    try {
      final duration = await player.duration;
      final position = await player.currentTime;
      if (!mounted || duration <= 0 || !position.isFinite) return;
      final result = asJson(
        await api.post('/learning/courses/${widget.course}/watch', {
          'youtube_url': widget.url,
          'position': position,
          'duration': duration,
          'ended': ended,
        }),
      );
      if (mounted) {
        setState(() {
          _finished = result['finished'] == true;
          _message =
              ended && !_finished
                  ? 'Quedaron tramos pendientes. Reproduce el video desde el inicio sin adelantar.'
                  : null;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(
          () =>
              _message =
                  'No se pudo registrar el avance. Revisa la conexión y reproduce el video de nuevo.',
        );
      }
    } finally {
      _sending = false;
      if (_pendingEnd) {
        _pendingEnd = false;
        unawaited(_record(ended: true));
      }
    }
  }

  Future<void> _mark() async {
    final api = context.read<AppState>().api;
    setState(() => _saving = true);
    try {
      final result = asJson(
        await api.post('/learning/courses/${widget.course}/seen'),
      );
      if (!mounted) return;
      final points = result['points'] as num? ?? 0;
      setState(() {
        _marked = true;
        _message =
            points > 0
                ? 'Ganaste $points puntos.'
                : 'Capacitación marcada como vista.';
      });
    } catch (error) {
      if (mounted) setState(() => _message = errorMessage(error));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    _subscription?.cancel();
    _player?.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      if (_player case final player?)
        YoutubePlayer(controller: player)
      else
        InkWell(
          onTap: _play,
          child: LearningCover(title: 'Reproducir video', url: widget.url),
        ),
      if (_message case final message?)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 10),
          child: Text(message),
        ),
      if (_marked)
        const Text('Visto')
      else ...[
        if (!_finished)
          const Text(
            'Termina de ver el video aquí para poder marcarlo como visto.',
          ),
        FilledButton(
          onPressed: _finished && !_saving ? _mark : null,
          child: const Text('Marcar como visto'),
        ),
      ],
      if (_player != null)
        TextButton(
          onPressed:
              () => launchUrl(
                Uri.parse(widget.url),
                mode: LaunchMode.externalApplication,
              ),
          child: const Text('Abrir en YouTube'),
        ),
    ],
  );
}
