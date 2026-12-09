import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:video_player/video_player.dart';

import '../core/api.dart';
import '../core/app_state.dart';
import '../core/course_video_downloads.dart';
import '../core/models.dart';
import '../widgets/ui.dart';

bool get _inlineVideo =>
    defaultTargetPlatform == TargetPlatform.android ||
    defaultTargetPlatform == TargetPlatform.iOS ||
    defaultTargetPlatform == TargetPlatform.macOS;

Future<void> _openInPlayer(BuildContext context, Uri uri) async {
  try {
    if (await launchUrl(uri, mode: LaunchMode.externalApplication)) return;
  } catch (_) {
    // The device may lack a program associated with this file.
  }
  if (context.mounted) {
    showMessage(context, 'El dispositivo no pudo abrir el video.');
  }
}

class CourseDownloadsPage extends StatefulWidget {
  const CourseDownloadsPage({super.key});
  @override
  State<CourseDownloadsPage> createState() => _CourseDownloadsPageState();
}

class _CourseDownloadsPageState extends State<CourseDownloadsPage> {
  late Future<List<CourseVideoDownload>> _videos = CourseVideoDownload.list(
    context.read<AppState>(),
  );

  @override
  Widget build(BuildContext context) => AgroPage(
    title: 'Capacitaciones descargadas',
    child: FutureBuilder<List<CourseVideoDownload>>(
      future: _videos,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const AgroLoading();
        }
        if (snapshot.hasError) {
          return const ErrorPanel('No pudimos abrir las descargas.');
        }
        final videos = snapshot.data ?? [];
        return ListView(
          padding: const EdgeInsets.all(20),
          children: [
            if (videos.isEmpty)
              const EmptyState(
                title: 'Todavía no hay videos descargados',
                message:
                    'Abre una capacitación con video para guardarla en este dispositivo.',
                icon: Icons.download_outlined,
              ),
            for (final item in videos) ...[
              ActionRow(
                icon: Icons.play_circle_outline,
                title: item.title,
                subtitle: 'Ver sin conexión',
                onTap: () => _playSaved(context, item),
                trailing: IconButton(
                  tooltip: 'Quitar descarga',
                  icon: const Icon(Icons.delete_outline),
                  onPressed: () async {
                    final state = context.read<AppState>();
                    if (!await confirmAction(
                      context,
                      title: 'Quitar descarga',
                      message:
                          'Podrás volver a descargar el video cuando tengas conexión.',
                      confirm: 'Quitar',
                    )) {
                      return;
                    }
                    try {
                      await item.remove(state);
                      if (mounted) {
                        setState(
                          () => _videos = CourseVideoDownload.list(state),
                        );
                      }
                    } catch (error) {
                      if (context.mounted) {
                        showMessage(context, errorMessage(error));
                      }
                    }
                  },
                ),
              ),
              smallGap,
            ],
          ],
        );
      },
    ),
  );
}

void _playSaved(BuildContext context, CourseVideoDownload item) {
  if (!_inlineVideo) {
    unawaited(_openInPlayer(context, item.file.uri));
    return;
  }
  pushPage(
    context,
    AgroPage(
      title: item.title,
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          _CourseFilePlayer(controller: VideoPlayerController.file(item.file)),
        ],
      ),
    ),
  );
}

class UploadedCourseVideo extends StatefulWidget {
  const UploadedCourseVideo({
    super.key,
    required this.id,
    required this.source,
    required this.title,
    required this.finished,
    required this.marked,
  });
  final String id;
  final String source;
  final String title;
  final bool finished;
  final bool marked;

  @override
  State<UploadedCourseVideo> createState() => _UploadedCourseVideoState();
}

class _UploadedCourseVideoState extends State<UploadedCourseVideo> {
  late Future<CourseVideoDownload?> _download = CourseVideoDownload.read(
    context.read<AppState>(),
    widget.id,
  );
  VideoPlayerController? _player;
  bool _busy = false;
  double? _progress;
  late bool _finished = widget.finished;
  late bool _marked = widget.marked;
  bool _sending = false;
  bool _pendingEnd = false;
  String? _message;

  Future<void> _prepare({required bool download}) async {
    if (_busy) return;
    final state = context.read<AppState>();
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      if (download && !kIsWeb) {
        final saved = await CourseVideoDownload.save(
          state,
          widget.id,
          widget.source,
          widget.title,
          (received, total) {
            if (mounted && total > 0) {
              setState(() => _progress = received / total);
            }
          },
        );
        if (mounted) {
          setState(() {
            _download = Future.value(saved);
            _message = 'Video guardado. Puedes verlo sin conexión.';
          });
        }
      } else {
        final query = download ? '?download=1' : '';
        final row = asJson(
          await state.api.get('/learning/courses/${widget.id}/video$query'),
        );
        if (!mounted) return;
        final uri = Uri.parse(row['url'] as String);
        if (!_inlineVideo || kIsWeb || download) {
          await _openInPlayer(context, uri);
        } else {
          setState(() => _player = VideoPlayerController.networkUrl(uri));
        }
      }
    } catch (error) {
      if (mounted) setState(() => _message = errorMessage(error));
    } finally {
      if (mounted) {
        setState(() {
          _busy = false;
          _progress = null;
        });
      }
    }
  }

  Future<void> _record(VideoPlayerValue value, bool ended) async {
    if (_finished || !mounted || value.duration.inMilliseconds == 0) return;
    if (_sending) {
      _pendingEnd |= ended;
      return;
    }
    final api = context.read<AppState>().api;
    _sending = true;
    try {
      final result = asJson(
        await api.post('/learning/courses/${widget.id}/watch', {
          'video_path': widget.source,
          'position': value.position.inMilliseconds / 1000,
          'duration': value.duration.inMilliseconds / 1000,
          'ended': ended,
        }),
      );
      if (mounted && result['finished'] == true) {
        setState(() => _finished = true);
      }
    } catch (_) {
      if (mounted) {
        setState(
          () =>
              _message =
                  'No se pudo registrar el avance. Puedes guardar el video para verlo sin conexión.',
        );
      }
    } finally {
      _sending = false;
      if (mounted && _pendingEnd && _player != null) {
        _pendingEnd = false;
        unawaited(_record(_player!.value, true));
      }
    }
  }

  Future<void> _mark() async {
    final api = context.read<AppState>().api;
    setState(() => _busy = true);
    try {
      final result = asJson(
        await api.post('/learning/courses/${widget.id}/seen'),
      );
      if (mounted) {
        setState(() {
          _marked = true;
          final points = result['points'] as num? ?? 0;
          _message =
              points > 0
                  ? 'Ganaste $points puntos.'
                  : 'Capacitación marcada como vista.';
        });
      }
    } catch (error) {
      if (mounted) setState(() => _message = errorMessage(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      if (_player case final player?)
        _CourseFilePlayer(controller: player, onWatch: _record)
      else
        PrimaryButton(
          'Ver video',
          icon: Icons.play_arrow,
          onPressed: _busy ? null : () => _prepare(download: false),
        ),
      smallGap,
      FutureBuilder<CourseVideoDownload?>(
        future: _download,
        builder: (context, snapshot) {
          final saved = snapshot.data;
          return OutlinedButton.icon(
            icon: Icon(
              saved?.source == widget.source
                  ? Icons.play_circle_outline
                  : Icons.download,
            ),
            label: Text(
              saved?.source == widget.source
                  ? 'Ver video guardado'
                  : 'Descargar para ver sin conexión',
            ),
            onPressed:
                _busy
                    ? null
                    : () {
                      if (saved != null && saved.source == widget.source) {
                        _playSaved(context, saved);
                      } else {
                        _prepare(download: true);
                      }
                    },
          );
        },
      ),
      if (_progress case final progress?)
        LinearProgressIndicator(
          value: progress,
          semanticsLabel: 'Descarga del video',
        ),
      if (_message case final message?)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Text(message),
        ),
      if (_marked)
        const Text('Visto')
      else if (_finished)
        TextButton(
          onPressed: _busy ? null : _mark,
          child: const Text('Marcar como visto'),
        ),
    ],
  );
}

class _CourseFilePlayer extends StatefulWidget {
  const _CourseFilePlayer({required this.controller, this.onWatch});
  final VideoPlayerController controller;
  final void Function(VideoPlayerValue value, bool ended)? onWatch;

  @override
  State<_CourseFilePlayer> createState() => _CourseFilePlayerState();
}

class _CourseFilePlayerState extends State<_CourseFilePlayer> {
  late final _initialization = widget.controller.initialize();
  Timer? _watch;
  bool _playing = false;
  bool _ended = false;

  @override
  void initState() {
    super.initState();
    final controller = widget.controller;
    if (widget.onWatch != null) {
      controller.addListener(_reportChange);
      _watch = Timer.periodic(const Duration(milliseconds: 2500), (_) {
        if (controller.value.isPlaying) {
          widget.onWatch!(controller.value, false);
        }
      });
    }
  }

  void _reportChange() {
    final value = widget.controller.value;
    if ((!_playing && value.isPlaying) || (!_ended && value.isCompleted)) {
      widget.onWatch!(value, value.isCompleted);
    }
    _playing = value.isPlaying;
    _ended = value.isCompleted;
  }

  @override
  void dispose() {
    _watch?.cancel();
    widget.controller.removeListener(_reportChange);
    unawaited(widget.controller.dispose());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<void>(
    future: _initialization,
    builder: (context, snapshot) {
      if (snapshot.hasError) {
        return const ErrorPanel('No se pudo reproducir este video.');
      }
      if (snapshot.connectionState == ConnectionState.waiting) {
        return const AgroLoading();
      }
      return ValueListenableBuilder<VideoPlayerValue>(
        valueListenable: widget.controller,
        builder:
            (context, value, _) => Column(
              children: [
                AspectRatio(
                  aspectRatio: value.aspectRatio,
                  child: VideoPlayer(widget.controller),
                ),
                VideoProgressIndicator(widget.controller, allowScrubbing: true),
                IconButton(
                  tooltip: value.isPlaying ? 'Pausar' : 'Reproducir',
                  icon: Icon(value.isPlaying ? Icons.pause : Icons.play_arrow),
                  onPressed:
                      value.isPlaying
                          ? widget.controller.pause
                          : widget.controller.play,
                ),
              ],
            ),
      );
    },
  );
}
