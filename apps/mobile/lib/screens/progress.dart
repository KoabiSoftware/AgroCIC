import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/ui.dart';
import 'crops.dart';
import 'learning.dart';
import 'reports.dart';
import 'work.dart';

class ProgressTab extends StatelessWidget {
  const ProgressTab({super.key});
  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final data = state.progress;
    final completed = (data['completed_challenges'] as num? ?? 0).toInt();
    final total = (data['total_challenges'] as num? ?? 0).toInt();
    final badges = asList(data['badges']);
    final next =
        asList(
          data['challenges'],
        ).where((challenge) => challenge['completed'] != true).toList();
    return RefreshIndicator(
      onRefresh: state.refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 10, 20, 100),
        children: [
          if (state.crop != null) ...[
            CropContext(onTap: () => pushPage(context, const CropListPage())),
            const SizedBox(height: 22),
          ],
          Text(
            'Tu progreso',
            style: Theme.of(context).textTheme.headlineMedium,
          ),
          smallGap,
          const Text(
            'Cada paso cuenta en tu cultivo.',
            style: TextStyle(color: AgroColors.muted),
          ),
          const SizedBox(height: 22),
          LimePanel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'PASO A PASO',
                  style: TextStyle(
                    color: AgroColors.background,
                    fontSize: 10,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 1.2,
                  ),
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Cultiva buenos hábitos',
                            style: Theme.of(context).textTheme.titleLarge
                                ?.copyWith(color: AgroColors.background),
                          ),
                          smallGap,
                          Text(
                            '${data['points'] ?? 0} puntos por tus registros.',
                            style: const TextStyle(
                              color: AgroColors.background,
                              fontSize: 13,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 14),
                    const FieldMedal(size: 76),
                  ],
                ),
                const SizedBox(height: 22),
                Text(
                  '$completed de $total desafíos completados',
                  style: const TextStyle(
                    color: AgroColors.background,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 10),
                ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: LinearProgressIndicator(
                    value: total == 0 ? 0 : (completed / total).clamp(0.0, 1.0),
                    minHeight: 9,
                    color: AgroColors.background,
                    backgroundColor: AgroColors.background.withValues(
                      alpha: .23,
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          PrimaryButton(
            'Ver mis desafíos',
            orange: true,
            onPressed: () => pushPage(context, const ChallengesPage()),
          ),
          if (next.isNotEmpty) ...[
            const SectionTitle('Próxima recompensa'),
            ActionRow(
              icon: Icons.workspace_premium_outlined,
              title: stringOf(next.first['title']),
              subtitle:
                  '+${next.first['points']} pts · ${stringOf(next.first['description'])}',
              onTap: () => pushPage(context, const ChallengesPage()),
            ),
          ],
          const SectionTitle('Logros obtenidos'),
          if (badges.isEmpty)
            const Surface(
              child: Text(
                'Tus primeros reconocimientos aparecerán cuando completes los desafíos. Todas las herramientas de tu cultivo ya están disponibles.',
              ),
            ),
          for (final badge in badges) ...[
            ActionRow(
              icon: Icons.workspace_premium_outlined,
              title: stringOf(badge['title'], 'Reconocimiento obtenido'),
              subtitle: 'Obtenido por tus registros',
              orange: true,
              onTap: () => pushPage(context, RecognitionPage(badge: badge)),
            ),
            gap,
          ],
          const SizedBox(height: 24),
          Surface(
            onTap: () => pushPage(context, const ChallengesPage()),
            child: const Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(Icons.info_outline, color: AgroColors.lime),
                SizedBox(width: 12),
                Expanded(
                  child: Text(
                    'Los puntos reconocen tu participación. No representan la salud del cultivo ni la precisión de una recomendación.',
                    style: TextStyle(color: AgroColors.muted),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class ChallengesPage extends StatelessWidget {
  const ChallengesPage({super.key});
  void openChallenge(BuildContext context, String id) {
    final crop = context.read<AppState>().crop;
    switch (id) {
      case 'first_crop':
        pushPage(context, const CropWizardPage());
      case 'first_report':
        if (crop == null) {
          pushPage(context, const CropWizardPage());
        } else {
          pushPage(context, const ReportFormPage(kind: 'crop'));
        }
      case 'first_activity':
        if (crop == null) {
          pushPage(context, const CropWizardPage());
        } else {
          pushPage(context, const ActivityFormPage());
        }
      case 'first_lesson':
        pushPage(context, const CoursesPage());
      default:
        showMessage(
          context,
          'Este desafío se completa con tus registros de la aplicación.',
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final challenges = asList(state.progress['challenges']);
    return AgroPage(
      title: 'Un hábito a la vez',
      subtitle: 'Los avances se reconocen al guardar tus registros.',
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          for (final challenge in challenges) ...[
            Surface(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(
                        challenge['completed'] == true
                            ? Icons.check_circle_outline
                            : Icons.flag_outlined,
                        color:
                            challenge['completed'] == true
                                ? AgroColors.lime
                                : AgroColors.orange,
                        size: 30,
                      ),
                      const Spacer(),
                      StatusPill(
                        challenge['completed'] == true
                            ? 'Completado'
                            : '+${challenge['points']} puntos',
                        orange: challenge['completed'] != true,
                      ),
                    ],
                  ),
                  gap,
                  Text(
                    stringOf(challenge['title']),
                    style: Theme.of(context).textTheme.titleLarge,
                  ),
                  smallGap,
                  Text(
                    stringOf(challenge['description']),
                    style: const TextStyle(color: AgroColors.muted),
                  ),
                  if (challenge['completed'] != true) ...[
                    gap,
                    PrimaryButton(
                      'Comenzar',
                      onPressed:
                          () =>
                              openChallenge(context, challenge['id'] as String),
                    ),
                  ],
                ],
              ),
            ),
            gap,
          ],
          const Text(
            'Tus registros y conocimientos permanecen aunque cambies de campaña. El reconocimiento es opcional.',
            style: TextStyle(color: AgroColors.muted),
          ),
        ],
      ),
    );
  }
}

class RecognitionPage extends StatelessWidget {
  const RecognitionPage({super.key, required this.badge});
  final Json badge;
  @override
  Widget build(BuildContext context) => AgroPage(
    title: 'Un avance para recordar',
    child: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const SizedBox(height: 44),
        const Center(child: FieldMedal(size: 150)),
        const SizedBox(height: 30),
        const Center(child: StatusPill('Reconocimiento obtenido')),
        const SizedBox(height: 24),
        Text(
          stringOf(badge['title']),
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.headlineLarge,
        ),
        gap,
        const Text(
          'Cada registro aporta contexto para conocer mejor tus cultivos. Sigue a tu ritmo.',
          textAlign: TextAlign.center,
          style: TextStyle(color: AgroColors.muted, fontSize: 17),
        ),
        const SizedBox(height: 28),
        LimePanel(
          child: Text(
            '${context.watch<AppState>().progress['points'] ?? 0} puntos acumulados',
            textAlign: TextAlign.center,
            style: const TextStyle(
              color: AgroColors.background,
              fontWeight: FontWeight.w700,
              fontSize: 20,
            ),
          ),
        ),
        const SizedBox(height: 28),
        PrimaryButton(
          'Seguir aprendiendo',
          orange: true,
          onPressed: () => pushPage(context, const CoursesPage()),
        ),
      ],
    ),
  );
}
