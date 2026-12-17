import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:youtube_player_iframe/youtube_player_iframe.dart';

import '../core/api.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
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
            padding: fieldPagePadding,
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

// Use an unauthenticated client. A network failure must not block the player.
Future<bool> youtubeExternalOnly(String id, {Dio? client}) async {
  final http = client ?? Dio();
  try {
    final response = await http
        .get<String>(
          'https://www.youtube.com/oembed',
          queryParameters: {
            'url': 'https://www.youtube.com/watch?v=$id',
            'format': 'json',
          },
          options: Options(
            responseType: ResponseType.plain,
            validateStatus: (_) => true,
          ),
        )
        .timeout(const Duration(seconds: 3));
    return response.statusCode == 401;
  } catch (_) {
    return false;
  } finally {
    if (client == null) http.close(force: true);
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

  late final String _videoId = youtubeVideoId(widget.url)!;
  bool _external = false;
  bool _checking = false;
  bool _playerFailed = false;
  late final Future<void> _availability;

  @override
  void initState() {
    super.initState();
    _availability = youtubeExternalOnly(_videoId).then((external) {
      if (mounted && external) setState(() => _external = true);
    });
  }

  Future<void> _openYoutube() async {
    try {
      if (await launchUrl(
        Uri.https('www.youtube.com', '/watch', {'v': _videoId}),
        mode: LaunchMode.externalApplication,
      )) {
        return;
      }
    } catch (_) {
      // The device might not have an app or browser for this link.
    }
    if (mounted) {
      showMessage(context, 'No se pudo abrir YouTube en este dispositivo.');
    }
  }

  Future<void> _play() async {
    if (_external) return _openYoutube();
    if (_checking || _player != null) return;
    setState(() => _checking = true);
    await _availability;
    if (!mounted) return;
    setState(() => _checking = false);
    if (_external) return;
    _playerFailed = false;
    _message = null;
    _state = null;
    final player = YoutubePlayerController.fromVideoId(
      videoId: _videoId,
      autoPlay: true,
      params: mobileYoutubeParams,
    );
    _player = player;
    _subscription = player.listen((value) {
      if (!mounted || _player != player) return;
      if (value.hasError) {
        _releasePlayer();
        setState(() {
          _external = const {
            YoutubeError.notEmbeddable,
            YoutubeError.sameAsNotEmbeddable,
            YoutubeError.sameAsNotEmbeddable2,
          }.contains(value.error);
          _playerFailed = !_external;
          _message =
              _external
                  ? null
                  : value.error == YoutubeError.videoNotFound
                  ? 'El video es privado o ya no está disponible.'
                  : 'No se pudo reproducir el video. Revisa tu conexión o ábrelo en YouTube.';
        });
        return;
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
      if (!mounted ||
          _player != player ||
          duration <= 0 ||
          !position.isFinite) {
        return;
      }
      final result = asJson(
        await api.post('/learning/courses/${widget.course}/watch', {
          'youtube_url': widget.url,
          'position': position,
          'duration': duration,
          'ended': ended,
        }),
      );
      if (mounted && _player == player) {
        setState(() {
          _finished = result['finished'] == true;
          _message =
              ended && !_finished
                  ? 'Quedaron tramos pendientes. Reproduce el video desde el inicio sin adelantar.'
                  : null;
        });
      }
    } catch (_) {
      if (mounted && _player == player) {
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

  void _releasePlayer() {
    _timer?.cancel();
    _subscription?.cancel();
    _player?.close();
    _player = null;
    _pendingEnd = false;
  }

  @override
  void dispose() {
    _releasePlayer();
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
      smallGap,
      if (_external) ...[
        FilledButton.icon(
          onPressed: _openYoutube,
          icon: const Icon(Icons.open_in_new_rounded, size: 19),
          label: const Text('Ver en YouTube'),
        ),
        smallGap,
        Text(
          _finished || _marked
              ? 'Este video solo se puede ver en YouTube.'
              : 'Este video solo se puede ver en YouTube. AgroCIC no puede registrar el avance fuera de la app.',
          style: TextStyle(color: context.agroColors.muted, fontSize: 13),
        ),
      ] else if (_checking)
        const LinearProgressIndicator(),
      if (_message case final message?)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 10),
          child: Text(message),
        ),
      if (_marked)
        const Text('Visto')
      else if (_finished)
        FilledButton(
          onPressed: _saving ? null : _mark,
          child: const Text('Marcar como visto'),
        )
      else if (!_external && !_playerFailed && !_checking)
        const Text(
          'Al terminar el video en AgroCIC podrás marcarlo como visto.',
        ),
      if (!_external && (_player != null || _playerFailed))
        Wrap(
          alignment: WrapAlignment.center,
          children: [
            if (_playerFailed)
              TextButton(onPressed: _play, child: const Text('Reintentar')),
            TextButton(
              onPressed: _openYoutube,
              child: const Text('Abrir en YouTube'),
            ),
          ],
        ),
    ],
  );
}
