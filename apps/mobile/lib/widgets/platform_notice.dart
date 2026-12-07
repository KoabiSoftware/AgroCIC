import 'package:flutter/material.dart';

import '../core/platform_status.dart';
import '../core/app_state.dart';

class PremiumAccessNotice extends StatefulWidget {
  const PremiumAccessNotice({super.key, required this.state});
  final AppState state;

  @override
  State<PremiumAccessNotice> createState() => _PremiumAccessNoticeState();
}

class _PremiumAccessNoticeState extends State<PremiumAccessNotice> {
  bool busy = false;
  bool failed = false;

  Future<void> dismiss() async {
    setState(() {
      busy = true;
      failed = false;
    });
    try {
      await widget.state.dismissPremiumNotice();
    } catch (_) {
      if (mounted) setState(() => failed = true);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final notice = widget.state.premiumNotice;
    if (notice == null) return const SizedBox.shrink();
    return SafeArea(
      child: Align(
        alignment: Alignment.topCenter,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, kToolbarHeight + 6, 12, 0),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 560),
            child: Material(
              color: Theme.of(context).colorScheme.surfaceContainerHigh,
              elevation: 8,
              borderRadius: BorderRadius.circular(12),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      notice['title']?.toString() ?? 'Acceso a Premium',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    Text(notice['body']?.toString() ?? ''),
                    if (failed)
                      const Text(
                        'No se pudo cerrar el aviso. Vuelve a intentarlo.',
                      ),
                    TextButton(
                      onPressed: busy ? null : dismiss,
                      child: const Text('Entendido'),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class MaintenanceNotice extends StatelessWidget {
  const MaintenanceNotice({super.key, required this.message});
  final String message;

  @override
  Widget build(BuildContext context) => Material(
    color: Theme.of(context).scaffoldBackgroundColor,
    child: SafeArea(
      child: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Image.asset(
                'assets/images/logo-mark.webp',
                width: 72,
                height: 72,
                semanticLabel: 'AgroCIC',
              ),
              const SizedBox(height: 16),
              Text(
                'Plataforma en mantenimiento',
                style: Theme.of(context).textTheme.titleLarge,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 8),
              Text(message, textAlign: TextAlign.center),
            ],
          ),
        ),
      ),
    ),
  );
}

class AndroidUpdateNotice extends StatelessWidget {
  const AndroidUpdateNotice({super.key, required this.status});
  final PlatformStatus status;

  @override
  Widget build(BuildContext context) => SafeArea(
    bottom: false,
    child: Align(
      alignment: Alignment.topCenter,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, kToolbarHeight + 6, 12, 0),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 560),
          child: Material(
            color: Theme.of(context).colorScheme.surfaceContainerHigh,
            elevation: 6,
            borderRadius: BorderRadius.circular(12),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Text(
                          'Hay una actualización pendiente',
                          style: TextStyle(fontWeight: FontWeight.w700),
                        ),
                        TextButton(
                          onPressed: () => status.openUpdate(),
                          child: const Text('Ver actualización'),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    tooltip: 'Cerrar aviso',
                    onPressed: status.dismissUpdate,
                    icon: const Icon(Icons.close, size: 18),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
