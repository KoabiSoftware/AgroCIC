import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../core/api.dart';
import '../core/app_state.dart';
import '../core/platform_status.dart';
import '../core/field_images.dart';
import '../core/models.dart';
import '../core/theme.dart';

const gap = SizedBox(height: 16);
const smallGap = SizedBox(height: 8);

class Brand extends StatelessWidget {
  const Brand({super.key, this.small = false});
  final bool small;
  @override
  Widget build(BuildContext context) => FittedBox(
    fit: BoxFit.scaleDown,
    alignment: Alignment.centerLeft,
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Image.asset(
          'assets/images/logo-mark.webp',
          width: small ? 32 : 44,
          height: small ? 32 : 44,
          fit: BoxFit.contain,
          errorBuilder:
              (_, __, ___) => Icon(
                Icons.eco,
                color: context.agroColors.accent,
                size: small ? 30 : 40,
              ),
        ),
        const SizedBox(width: 7),
        Text(
          'AgroCIC',
          style: TextStyle(
            fontSize: small ? 23 : 29,
            fontWeight: FontWeight.w800,
            letterSpacing: -1,
          ),
        ),
      ],
    ),
  );
}

const fieldInset = 10.0;
const fieldPagePadding = EdgeInsets.fromLTRB(fieldInset, 10, fieldInset, 24);
// With extendBody the Scaffold reports the complete floating bar and
// the system gesture inset here. Leave the last action clear of both.
EdgeInsets fieldTabPadding(BuildContext context) {
  final bottom = MediaQuery.paddingOf(context).bottom;
  return EdgeInsets.fromLTRB(
    fieldInset,
    8,
    fieldInset,
    bottom > 0 ? bottom : 24,
  );
}

class FieldCover extends StatelessWidget {
  const FieldCover({
    super.key,
    required this.asset,
    required this.child,
    this.onTap,
    this.minHeight = 124,
  });
  final String asset;
  final Widget child;
  final VoidCallback? onTap;
  final double minHeight;
  @override
  Widget build(BuildContext context) => Material(
    color: const Color(0xff153e31),
    borderRadius: BorderRadius.circular(20),
    clipBehavior: Clip.antiAlias,
    child: Ink.image(
      image: AssetImage('assets/images/$asset'),
      fit: BoxFit.cover,
      child: Ink(
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            colors: [Color(0xf5093026), Color(0xd40b3128), Color(0x58061810)],
            stops: [0, .53, 1],
          ),
        ),
        child: InkWell(
          onTap: onTap,
          child: Container(
            constraints: BoxConstraints(minHeight: minHeight),
            alignment: Alignment.centerLeft,
            padding: const EdgeInsets.all(16),
            child: DefaultTextStyle.merge(
              style: const TextStyle(color: Colors.white),
              child: child,
            ),
          ),
        ),
      ),
    ),
  );
}

/// Only the four main tabs own this gesture. Detail routes use normal scrolling.
class TabRefresh extends StatelessWidget {
  const TabRefresh({super.key, required this.child});
  final Widget child;

  Future<void> _refresh(BuildContext context) async {
    final app = context.read<AppState>();
    if (app.refreshingAll || ModalRoute.of(context)?.isCurrent == false) return;
    unawaited(context.read<PlatformStatus?>()?.refresh());
    // A slow network must not hold the indicator over the page indefinitely.
    await app.refreshAll().timeout(
      const Duration(seconds: 6),
      onTimeout: () {
        if (context.mounted &&
            TickerMode.valuesOf(context).enabled &&
            ModalRoute.of(context)?.isCurrent == true) {
          showMessage(context, 'La actualización continúa en segundo plano.');
        }
      },
    );
  }

  @override
  Widget build(BuildContext context) => RefreshIndicator(
    displacement: 30,
    strokeWidth: 2.5,
    triggerMode: RefreshIndicatorTriggerMode.onEdge,
    onRefresh: () => _refresh(context),
    notificationPredicate:
        (notice) =>
            notice.depth == 0 &&
            notice.metrics.axisDirection == AxisDirection.down,
    child: ScrollConfiguration(
      behavior: ScrollConfiguration.of(context).copyWith(
        overscroll: false,
        // Keep short lists draggable without removing their scroll boundaries.
        physics: const ClampingScrollPhysics(
          parent: AlwaysScrollableScrollPhysics(),
        ),
      ),
      child: child,
    ),
  );
}

class AgroPage extends StatelessWidget {
  const AgroPage({
    super.key,
    required this.title,
    required this.child,
    this.actions,
    this.bottom,
    this.subtitle,
  });
  final String title;
  final String? subtitle;
  final Widget child;
  final List<Widget>? actions;
  final Widget? bottom;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      titleSpacing: fieldInset,
      title: Text(title, maxLines: 2, overflow: TextOverflow.ellipsis),
      actions: actions,
    ),
    bottomNavigationBar:
        bottom == null
            ? null
            : SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(
                  fieldInset,
                  8,
                  fieldInset,
                  12,
                ),
                child: bottom,
              ),
            ),
    body: SafeArea(
      top: false,
      child: Center(
        child: ConstrainedBox(
          constraints: BoxConstraints(
            maxWidth: MediaQuery.sizeOf(context).width >= 1024 ? 840 : 640,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (subtitle != null)
                Padding(
                  padding: const EdgeInsets.fromLTRB(
                    fieldInset,
                    8,
                    fieldInset,
                    0,
                  ),
                  child: Text(
                    subtitle!,
                    style: TextStyle(color: context.agroColors.muted),
                  ),
                ),
              Expanded(child: child),
            ],
          ),
        ),
      ),
    ),
  );
}

class ResponsiveSections extends StatelessWidget {
  const ResponsiveSections({
    super.key,
    required this.first,
    required this.second,
  });

  final List<Widget> first;
  final List<Widget> second;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      if (constraints.maxWidth < 740 || second.isEmpty) {
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [...first, ...second],
        );
      }
      return Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: first,
            ),
          ),
          const SizedBox(width: 24),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: second,
            ),
          ),
        ],
      );
    },
  );
}

class Surface extends StatelessWidget {
  const Surface({
    super.key,
    required this.child,
    this.color,
    this.padding = const EdgeInsets.all(14),
    this.onTap,
  });
  final Widget child;
  final Color? color;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => Material(
    color: color ?? context.agroColors.surface,
    shape: RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(19),
      side: BorderSide(color: context.agroColors.border),
    ),
    clipBehavior: Clip.antiAlias,
    child: InkWell(
      onTap: onTap,
      child: Padding(padding: padding, child: child),
    ),
  );
}

class LimePanel extends StatelessWidget {
  const LimePanel({super.key, required this.child, this.onTap});
  final Widget child;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => ClipRRect(
    borderRadius: BorderRadius.circular(20),
    child: Material(
      color: context.agroColors.softGreen,
      child: Ink(
        decoration: BoxDecoration(
          gradient: LinearGradient(
            colors: [
              context.agroColors.bannerStart,
              context.agroColors.softGreen,
            ],
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
          ),
        ),
        child: InkWell(
          onTap: onTap,
          child: CustomPaint(
            painter: ContourPainter(
              context.agroColors.text.withValues(alpha: .12),
            ),
            child: Padding(padding: const EdgeInsets.all(20), child: child),
          ),
        ),
      ),
    ),
  );
}

class ContourPainter extends CustomPainter {
  const ContourPainter(this.color);
  final Color color;
  @override
  void paint(Canvas canvas, Size size) {
    final paint =
        Paint()
          ..color = color
          ..style = PaintingStyle.stroke
          ..strokeWidth = .8;
    for (var i = 0; i < 9; i++) {
      final shift = i * 14.0;
      final path =
          Path()
            ..moveTo(size.width * .43 + shift, size.height + 20)
            ..cubicTo(
              size.width * .78 + shift,
              size.height * .93,
              size.width * .63 + shift,
              size.height * .48,
              size.width + 24,
              size.height * .4 - shift,
            );
      canvas.drawPath(path, paint);
    }
  }

  @override
  bool shouldRepaint(covariant ContourPainter oldDelegate) =>
      color != oldDelegate.color;
}

class FieldMedal extends StatelessWidget {
  const FieldMedal({super.key, this.size = 84});
  final double size;
  @override
  Widget build(BuildContext context) => Container(
    width: size,
    height: size,
    decoration: BoxDecoration(
      shape: BoxShape.circle,
      gradient: const LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [Color(0xFF303030), Color(0xFF101010)],
      ),
      border: Border.all(color: const Color(0xFFEAC56C), width: 4),
      boxShadow: [
        BoxShadow(
          color: Colors.black.withValues(alpha: .18),
          blurRadius: 12,
          offset: const Offset(0, 4),
        ),
      ],
    ),
    child: Icon(
      Icons.spa_outlined,
      size: size * .53,
      color: context.agroColors.green,
    ),
  );
}

class SectionTitle extends StatelessWidget {
  const SectionTitle(this.text, {super.key, this.trailing});
  final String text;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 16),
    child: Row(
      children: [
        Container(
          width: 5,
          height: 24,
          margin: const EdgeInsets.only(right: 10),
          decoration: BoxDecoration(
            color: context.agroColors.orange,
            borderRadius: BorderRadius.circular(3),
          ),
        ),
        Expanded(
          child: Text(text, style: Theme.of(context).textTheme.titleLarge),
        ),
        if (trailing != null) trailing!,
      ],
    ),
  );
}

class StatusPill extends StatelessWidget {
  const StatusPill(this.label, {super.key, this.orange = false});
  final String label;
  final bool orange;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
    decoration: BoxDecoration(
      color: (orange ? context.agroColors.orange : context.agroColors.accent)
          .withValues(alpha: .13),
      borderRadius: BorderRadius.circular(99),
    ),
    child: Text(
      label,
      style: TextStyle(
        color: orange ? context.agroColors.orange : context.agroColors.accent,
        fontSize: 12,
        fontWeight: FontWeight.w600,
      ),
    ),
  );
}

class PrimaryButton extends StatelessWidget {
  const PrimaryButton(
    this.label, {
    super.key,
    required this.onPressed,
    this.busy = false,
    this.orange = true,
    this.icon,
  });
  final String label;
  final VoidCallback? onPressed;
  final bool busy;
  final bool orange;
  final IconData? icon;
  @override
  Widget build(BuildContext context) => FilledButton(
    onPressed: busy ? null : onPressed,
    style:
        orange
            ? FilledButton.styleFrom(
              backgroundColor: context.agroColors.action,
              foregroundColor: context.agroColors.onAction,
            )
            : null,
    child: Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (busy)
          const SizedBox(
            width: 20,
            height: 20,
            child: CircularProgressIndicator(strokeWidth: 2),
          )
        else if (icon != null)
          Icon(icon, size: 21),
        if (busy || icon != null) const SizedBox(width: 9),
        Flexible(child: Text(label, textAlign: TextAlign.center)),
      ],
    ),
  );
}

class ActionRow extends StatelessWidget {
  const ActionRow({
    super.key,
    required this.icon,
    required this.title,
    this.subtitle,
    this.onTap,
    this.trailing,
    this.orange = false,
    this.compact = false,
  });
  final IconData icon;
  final String title;
  final String? subtitle;
  final VoidCallback? onTap;
  final Widget? trailing;
  final bool orange;
  final bool compact;
  @override
  Widget build(BuildContext context) => Surface(
    onTap: onTap,
    padding:
        compact
            ? const EdgeInsets.symmetric(vertical: 7, horizontal: 10)
            : const EdgeInsets.all(14),
    child: Row(
      children: [
        Container(
          width: compact ? 32 : 46,
          height: compact ? 32 : 46,
          decoration: BoxDecoration(
            color: (orange
                    ? context.agroColors.orange
                    : context.agroColors.accent)
                .withValues(alpha: .12),
            borderRadius: BorderRadius.circular(13),
          ),
          child: Icon(
            icon,
            size: compact ? 19 : 24,
            color:
                orange ? context.agroColors.orange : context.agroColors.accent,
          ),
        ),
        SizedBox(width: compact ? 9 : 14),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: Theme.of(context).textTheme.titleMedium?.copyWith(
                  fontSize: compact ? 14 : null,
                ),
              ),
              if (subtitle != null) ...[
                const SizedBox(height: 3),
                Text(
                  subtitle!,
                  style: TextStyle(
                    color: context.agroColors.muted,
                    fontSize: compact ? 12 : 13,
                  ),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(width: 8),
        trailing ??
            Icon(
              compact ? Icons.chevron_right : Icons.arrow_forward_rounded,
              color:
                  compact
                      ? context.agroColors.muted
                      : context.agroColors.orange,
              size: compact ? 19 : 22,
            ),
      ],
    ),
  );
}

class CropContext extends StatelessWidget {
  const CropContext({super.key, this.crop, this.onTap});
  final Json? crop;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) {
    final current = crop ?? context.watch<AppState>().crop;
    if (current == null) return const SizedBox.shrink();
    return Surface(
      padding: const EdgeInsets.all(12),
      onTap: onTap,
      child: Row(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(28),
            child: Image.asset(
              'assets/images/${cropImage(current)}',
              width: 50,
              height: 50,
              fit: BoxFit.cover,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  cropTitle(current),
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  stringOf(
                    current['location_label'],
                    'Ubicación por completar',
                  ),
                  style: TextStyle(
                    fontSize: 13,
                    color: context.agroColors.muted,
                  ),
                ),
              ],
            ),
          ),
          if (onTap != null)
            Icon(Icons.expand_more, color: context.agroColors.accent),
        ],
      ),
    );
  }
}

class EmptyState extends StatelessWidget {
  const EmptyState({
    super.key,
    required this.title,
    required this.message,
    this.icon = Icons.eco_outlined,
    this.action,
  });
  final String title;
  final String message;
  final IconData icon;
  final Widget? action;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 32),
    child: Column(
      children: [
        Icon(icon, color: context.agroColors.accent, size: 48),
        gap,
        Text(
          title,
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.titleLarge,
        ),
        smallGap,
        Text(
          message,
          textAlign: TextAlign.center,
          style: TextStyle(color: context.agroColors.muted),
        ),
        if (action != null) ...[const SizedBox(height: 24), action!],
      ],
    ),
  );
}

class ErrorPanel extends StatelessWidget {
  const ErrorPanel(this.message, {super.key, this.onRetry});
  final String message;
  final VoidCallback? onRetry;
  @override
  Widget build(BuildContext context) => Surface(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(Icons.info_outline, color: context.agroColors.orange),
        smallGap,
        Text(message, style: TextStyle(color: context.agroColors.muted)),
        if (onRetry != null)
          TextButton(
            onPressed: onRetry,
            child: const Text('Volver a intentar'),
          ),
      ],
    ),
  );
}

class RemoteBody extends StatefulWidget {
  const RemoteBody({
    super.key,
    required this.load,
    required this.builder,
    this.revision = 0,
    this.keepData = true,
    this.initialData,
    this.loadingView,
    this.listenToRefresh = true,
  });
  final Future<dynamic> Function() load;
  final Widget Function(dynamic data, VoidCallback reload) builder;
  final int revision;
  final bool keepData;
  final Object? initialData;
  final Widget? loadingView;
  final bool listenToRefresh;
  @override
  State<RemoteBody> createState() => _RemoteBodyState();
}

class _RemoteBodyState extends State<RemoteBody> {
  late Future<dynamic> future;
  AppState? app;
  @override
  void dispose() {
    app?.refreshers.remove(reload);
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    if (widget.listenToRefresh) {
      app = context.read<AppState?>();
      app?.refreshers.add(reload);
    }
    future = widget.load();
  }

  @override
  void didUpdateWidget(RemoteBody oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.revision != widget.revision) future = widget.load();
  }

  Future<void> reload() async {
    if (!mounted) return;
    final next = widget.load();
    setState(() {
      future = next;
    });
    try {
      await next;
    } catch (_) {
      /* FutureBuilder displays the failure. */
    }
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<dynamic>(
    future: future,
    initialData: widget.initialData,
    builder: (context, snapshot) {
      if (snapshot.connectionState == ConnectionState.waiting &&
          (!snapshot.hasData || (!widget.keepData && widget.revision == 0))) {
        return widget.loadingView ?? const AgroLoading();
      }
      if (snapshot.hasError) {
        return ListView(
          padding: fieldPagePadding,
          children: [
            ErrorPanel(
              errorMessage(snapshot.error!),
              onRetry: () {
                reload();
              },
            ),
          ],
        );
      }
      final content = widget.builder(snapshot.data, () {
        reload();
      });
      return content;
    },
  );
}

class AgroLoading extends StatelessWidget {
  const AgroLoading({super.key});

  @override
  Widget build(BuildContext context) => Center(
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Image.asset(
          'assets/images/logo-mark.webp',
          width: 62,
          height: 62,
          semanticLabel: 'AgroCIC',
        ),
        const Text('Cargando…'),
      ],
    ),
  );
}

Widget formField(
  String label,
  TextEditingController controller, {
  bool required = false,
  int maxLines = 1,
  TextInputType? keyboardType,
  String? hint,
  IconData? icon,
  Iterable<String>? autofillHints,
  String? Function(String?)? validator,
}) => Padding(
  padding: const EdgeInsets.only(bottom: 16),
  child: TextFormField(
    controller: controller,
    autofillHints: autofillHints,
    maxLines: maxLines,
    keyboardType: keyboardType,
    decoration: InputDecoration(
      labelText: label,
      hintText: hint,
      prefixIcon: icon == null ? null : Icon(icon),
    ),
    validator:
        validator ??
        (value) =>
            required && (value == null || value.trim().isEmpty)
                ? 'Completa este campo.'
                : null,
  ),
);

Future<void> pushPage(BuildContext context, Widget page) async {
  await Navigator.of(
    context,
  ).push(MaterialPageRoute<void>(builder: (_) => page));
}

class CropTypeImage extends StatelessWidget {
  const CropTypeImage({
    super.key,
    required this.crop,
    required this.height,
    this.width = double.infinity,
  });

  final Json crop;
  final double height;
  final double width;

  @override
  Widget build(BuildContext context) => Image.asset(
    'assets/images/${cropImage(crop)}',
    gaplessPlayback: true,
    height: height,
    width: width,
    fit: BoxFit.cover,
    errorBuilder:
        (_, _, _) => Image.asset(
          'assets/images/field-aerial.webp',
          height: height,
          width: width,
          fit: BoxFit.cover,
        ),
  );
}

void showMessage(BuildContext context, String message) {
  ScaffoldMessenger.of(context)
    ..removeCurrentSnackBar()
    ..showSnackBar(
      SnackBar(content: Text(message), duration: const Duration(seconds: 3)),
    );
}

Future<bool> confirmAction(
  BuildContext context, {
  required String title,
  required String message,
  String confirm = 'Confirmar',
}) async =>
    await showDialog<bool>(
      context: context,
      builder:
          (context) => AlertDialog(
            title: Text(title),
            content: Text(message),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context, false),
                child: const Text('Cancelar'),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(context, true),
                child: Text(confirm),
              ),
            ],
          ),
    ) ??
    false;

class SignedPhoto extends StatefulWidget {
  const SignedPhoto(this.path, {super.key, this.height = 200});
  final String path;
  final double height;
  @override
  State<SignedPhoto> createState() => _SignedPhotoState();
}

class _SignedPhotoState extends State<SignedPhoto> {
  late Future<String> url;
  @override
  void initState() {
    super.initState();
    url = context.read<AppState>().api.signedUrl(widget.path);
  }

  @override
  Widget build(BuildContext context) => ClipRRect(
    borderRadius: BorderRadius.circular(16),
    child: FutureBuilder<String>(
      future: url,
      builder: (context, snapshot) {
        if (snapshot.hasData && snapshot.data!.isNotEmpty) {
          return Image(
            image: FieldPhoto(context.read<AppState>().photos, snapshot.data!),
            gaplessPlayback: true,
            height: widget.height,
            width: double.infinity,
            fit: BoxFit.cover,
            errorBuilder:
                (_, __, ___) => SizedBox(
                  height: widget.height,
                  child: const Center(
                    child: Text('No se pudo cargar la imagen.'),
                  ),
                ),
          );
        }
        return SizedBox(
          height: widget.height,
          child: Center(
            child:
                snapshot.hasError
                    ? const Icon(Icons.broken_image_outlined)
                    : const CircularProgressIndicator(),
          ),
        );
      },
    ),
  );
}
