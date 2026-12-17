import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../core/api.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/ui.dart';

class CourseRewardAction extends StatefulWidget {
  const CourseRewardAction({
    super.key,
    required this.course,
    required this.onChange,
    required this.onOpen,
    this.compact = false,
  });
  final Json course;
  final VoidCallback onChange;
  final VoidCallback onOpen;
  final bool compact;

  @override
  State<CourseRewardAction> createState() => _CourseRewardActionState();
}

class _CourseRewardActionState extends State<CourseRewardAction> {
  bool busy = false;

  Future<void> redeem(int cost) async {
    setState(() => busy = true);
    try {
      final course = widget.course;
      final approved = await confirmAction(
        context,
        title: 'Canjear capacitación',
        message:
            'Usarás $cost monedas para abrir ${course['title']}. Tus puntos para subir de nivel se conservan.',
        confirm: 'Confirmar canje',
      );
      if (!mounted || !approved) return;
      await context.read<AppState>().redeemCourse(stringOf(course['id']), cost);
      if (!mounted) return;
      widget.onChange();
      showMessage(context, 'Capacitación canjeada.');
    } catch (failure) {
      if (mounted) showMessage(context, errorMessage(failure));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final course = widget.course;
    if (course['locked'] != true) {
      return OutlinedButton(
        onPressed: widget.onOpen,
        child: Text(
          course['redeemed'] == true
              ? 'Abrir capacitación canjeada'
              : 'Abrir capacitación',
        ),
      );
    }
    final points = (course['points_needed'] as num? ?? 0).toInt();
    final cost = (course['coin_cost'] as num? ?? 0).toInt();
    final needed = (course['coins_needed'] as num? ?? 0).toInt();
    if (points > 0) {
      return Text('Desde ${course['required_level']} · faltan $points puntos');
    }
    if (needed > 0) return Text('$cost monedas · te faltan $needed');
    if (cost == 0) return const Text('Capacitación bloqueada');
    return FilledButton(
      style:
          widget.compact
              ? FilledButton.styleFrom(
                minimumSize: const Size(0, 34),
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 6,
                ),
                backgroundColor: context.agroColors.softGreen,
                foregroundColor: context.agroColors.accent,
                textStyle: Theme.of(context).textTheme.labelMedium?.copyWith(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                ),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              )
              : null,
      onPressed: busy ? null : () => redeem(cost),
      child: Text(busy ? 'Procesando…' : 'Canjear por $cost monedas'),
    );
  }
}
