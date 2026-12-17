import 'package:flutter/material.dart';

import '../core/models.dart';
import 'ui.dart';

class ParcelBanner extends StatelessWidget {
  const ParcelBanner({
    super.key,
    required this.crop,
    required this.parcels,
    required this.onSelect,
    this.onAdd,
    this.footer,
    this.compact = false,
  });

  final Json crop;
  final List<Json> parcels;
  final ValueChanged<String> onSelect;
  final VoidCallback? onAdd;
  final Widget? footer;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final name = stringOf(crop['name']);
    final type = stringOf(asJson(crop['crop_type'])['name'], 'Cultivo');
    final stage = stageLabels[crop['stage']] ?? 'Por confirmar';
    final area = crop['area_ha'] != null ? "${crop['area_ha']} ha" : null;
    final isOverview = onAdd != null;
    final caption = [
      type,
      stage,
      if (isOverview && area != null) area,
    ].join(' · ');
    return ClipRRect(
      borderRadius: BorderRadius.circular(16),
      child: Stack(
        children: [
          Positioned.fill(
            child: ExcludeSemantics(
              child: CropTypeImage(crop: crop, height: double.infinity),
            ),
          ),
          const Positioned.fill(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  colors: [
                    Color(0xFF0B3219),
                    Color(0xD5123819),
                    Color(0x1A123516),
                  ],
                  stops: [0, .46, 1],
                ),
              ),
            ),
          ),
          const Positioned.fill(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.bottomCenter,
                  end: Alignment.topCenter,
                  colors: [Color(0xDA102C15), Colors.transparent],
                ),
              ),
            ),
          ),
          Padding(
            padding: EdgeInsets.all(compact ? 12 : 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (!isOverview)
                  Text(
                    caption,
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: compact ? 12 : null,
                    ),
                  ),
                Align(
                  alignment: Alignment.centerLeft,
                  child: PopupMenuButton<String>(
                    position: PopupMenuPosition.under,
                    tooltip: 'Cambiar parcela. Parcela activa: $name',
                    onSelected: onSelect,
                    itemBuilder:
                        (context) => [
                          for (final item in parcels)
                            PopupMenuItem<String>(
                              value: stringOf(item['id']),
                              child: Text(stringOf(item['name'])),
                            ),
                        ],
                    child: ConstrainedBox(
                      constraints: BoxConstraints(minHeight: compact ? 36 : 44),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Flexible(
                            child: Text(
                              name,
                              style: TextStyle(
                                color: Colors.white,
                                fontSize: compact ? 23 : 25,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                          const SizedBox(width: 5),
                          const Icon(Icons.expand_more, color: Colors.white),
                        ],
                      ),
                    ),
                  ),
                ),
                if (isOverview)
                  Text(
                    caption,
                    style: const TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                _BannerLine(
                  icon: Icons.place_outlined,
                  text: stringOf(
                    crop['location_label'],
                    'Ubicación por completar',
                  ),
                  compact: compact,
                ),
                if (!isOverview)
                  _BannerLine(
                    icon: Icons.crop_free,
                    text: area ?? 'Superficie por completar',
                    compact: compact,
                  ),
                if (onAdd case final add?) ...[
                  SizedBox(height: compact ? 5 : 8),
                  Align(
                    alignment: Alignment.centerLeft,
                    child: ParcelBannerButton(
                      label: 'Agregar parcela',
                      compact: compact,
                      icon: Icons.add,
                      onPressed: add,
                    ),
                  ),
                ],
                if (footer case final details?) ...[
                  SizedBox(height: compact ? 6 : 12),
                  details,
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _BannerLine extends StatelessWidget {
  const _BannerLine({
    required this.icon,
    required this.text,
    this.compact = false,
  });

  final IconData icon;
  final String text;
  final bool compact;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: 5),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, color: Colors.white, size: 17),
        const SizedBox(width: 5),
        Flexible(
          child: Text(
            text,
            style: TextStyle(
              color: Colors.white,
              fontSize: compact ? 12 : null,
            ),
          ),
        ),
      ],
    ),
  );
}

class ParcelBannerButton extends StatelessWidget {
  const ParcelBannerButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.compact = false,
  });

  final String label;
  final VoidCallback onPressed;
  final IconData? icon;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final style = FilledButton.styleFrom(
      backgroundColor: Colors.white,
      foregroundColor: const Color(0xFF17552A),
      minimumSize: Size(0, compact ? 32 : 44),
      padding: EdgeInsets.symmetric(horizontal: 12, vertical: compact ? 5 : 8),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(9)),
      textStyle: TextStyle(
        fontFamily: "Roboto",
        fontWeight: FontWeight.w700,
        fontSize: compact ? 12 : null,
      ),
    );
    final text = Text(label, textAlign: TextAlign.center);
    return icon != null
        ? FilledButton.icon(
          style: style,
          onPressed: onPressed,
          icon: Icon(icon, size: 17),
          label: text,
        )
        : FilledButton(style: style, onPressed: onPressed, child: text);
  }
}
