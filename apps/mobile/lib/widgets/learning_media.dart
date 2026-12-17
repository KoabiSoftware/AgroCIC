import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:youtube_player_iframe/youtube_player_iframe.dart';

import '../core/theme.dart';
import '../core/field_images.dart';
import '../core/app_state.dart';
import 'package:provider/provider.dart';

// The local WebView must identify the app that embeds the player.
const mobileYoutubeParams = YoutubePlayerParams(
  origin: 'https://io.agrocic.app',
  showFullscreenButton: true,
);

class TrainingDescription extends StatefulWidget {
  const TrainingDescription({super.key, required this.text});
  final String text;

  @override
  State<TrainingDescription> createState() => _TrainingDescriptionState();
}

class _TrainingDescriptionState extends State<TrainingDescription> {
  bool _expanded = false;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(
        widget.text,
        maxLines: _expanded ? null : 3,
        overflow: _expanded ? null : TextOverflow.ellipsis,
      ),
      if (widget.text.length > 120)
        TextButton(
          onPressed: () => setState(() => _expanded = !_expanded),
          child: Text(_expanded ? 'Leer menos' : 'Leer más'),
        ),
    ],
  );
}

String? youtubeVideoId(String value) {
  final url = Uri.tryParse(value.trim());
  if (url == null ||
      !{'https', 'http'}.contains(url.scheme) ||
      (url.hasPort && url.port != (url.scheme == 'https' ? 443 : 80)) ||
      url.userInfo.isNotEmpty) {
    return null;
  }
  final segments = url.pathSegments.toList();
  if (segments.isNotEmpty && segments.last.isEmpty) segments.removeLast();
  if (segments.isEmpty) return null;
  String? id;
  if (url.host == 'youtu.be' && segments.length == 1) id = segments.first;
  if ({'youtube.com', 'www.youtube.com', 'm.youtube.com'}.contains(url.host)) {
    if (segments.first == 'watch' && segments.length == 1) {
      id = url.queryParametersAll['v']?.firstOrNull;
    }
    if ({'shorts', 'live', 'embed'}.contains(segments.first) &&
        segments.length == 2) {
      id = segments[1];
    }
  }
  return id != null && RegExp(r'^[A-Za-z0-9_-]{11}$').hasMatch(id) ? id : null;
}

class LearningCover extends StatelessWidget {
  const LearningCover({
    super.key,
    required this.title,
    this.url = '',
    this.image,
    this.playable = false,
    this.thumbnail = false,
  });
  final String title;
  final String url;
  final String? image;
  final bool playable;
  final bool thumbnail;

  @override
  Widget build(BuildContext context) {
    final id = youtubeVideoId(url);
    final cache = context.read<AppState?>()?.photos;
    ImageProvider cover(String uri) =>
        cache == null ? NetworkImage(uri) : FieldPhoto(cache, uri);
    if (id == null && image == null) return const SizedBox.shrink();
    final local = Image.asset(
      'assets/images/${(image ?? 'farmer.webp').split('/').last}',
      fit: BoxFit.cover,
      errorBuilder:
          (_, __, ___) =>
              Image.asset('assets/images/farmer.webp', fit: BoxFit.cover),
    );
    final fallback =
        image?.startsWith('https://') == true
            ? Image(
              image: cover(image!),
              gaplessPlayback: true,
              fit: BoxFit.cover,
              errorBuilder: (_, __, ___) => local,
            )
            : local;
    final preview = AspectRatio(
      aspectRatio: thumbnail ? 4 / 3 : 16 / 9,
      child: Stack(
        fit: StackFit.expand,
        children: [
          if (id == null)
            fallback
          else ...[
            Image(
              image: cover('https://i.ytimg.com/vi/$id/mqdefault.jpg'),
              gaplessPlayback: true,
              fit: BoxFit.cover,
              errorBuilder: (_, __, ___) => fallback,
              frameBuilder:
                  (context, child, frame, sync) =>
                      frame == null && !sync ? fallback : child,
            ),
            if (!thumbnail)
              Center(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    color: context.agroColors.action,
                    borderRadius: BorderRadius.all(Radius.circular(12)),
                  ),
                  child: Padding(
                    padding: EdgeInsets.symmetric(horizontal: 15, vertical: 6),
                    child: Icon(
                      Icons.play_arrow_rounded,
                      color: context.agroColors.onAction,
                      size: 29,
                    ),
                  ),
                ),
              ),
          ],
        ],
      ),
    );
    return ClipRRect(
      borderRadius: BorderRadius.circular(thumbnail ? 12 : 16),
      child:
          id != null && playable
              ? Semantics(
                button: true,
                label: 'Reproducir video: $title',
                child: GestureDetector(
                  onTap:
                      () => Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => _LearningVideo(id: id, title: title),
                        ),
                      ),
                  child: preview,
                ),
              )
              : preview,
    );
  }
}

class _LearningVideo extends StatefulWidget {
  const _LearningVideo({required this.id, required this.title});

  final String id;
  final String title;

  @override
  State<_LearningVideo> createState() => _LearningVideoState();
}

class _LearningVideoState extends State<_LearningVideo> {
  late final controller = YoutubePlayerController.fromVideoId(
    videoId: widget.id,
    autoPlay: true,
    params: mobileYoutubeParams,
  );

  @override
  void dispose() {
    controller.close();
    super.dispose();
  }

  Future<void> openYouTube() async {
    try {
      if (await launchUrl(
        Uri.https('www.youtube.com', '/watch', {'v': widget.id}),
        mode: LaunchMode.externalApplication,
      )) {
        return;
      }
    } catch (_) {
      // Report a browser or app launch failure below.
    }
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('No se pudo abrir el video de YouTube.')),
      );
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.title)),
    body: SafeArea(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          YoutubePlayer(controller: controller),
          TextButton(
            onPressed: openYouTube,
            child: const Text('Abrir en YouTube'),
          ),
        ],
      ),
    ),
  );
}
