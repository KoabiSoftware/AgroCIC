import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../core/api.dart';
import '../core/app_state.dart';
import '../core/config.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/ui.dart';
import 'auth.dart';
import 'crops.dart';
import 'learning.dart';
import 'parcel_services.dart';
import 'reports.dart';

class ProfileTab extends StatelessWidget {
  const ProfileTab({super.key});
  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final name = stringOf(state.profile['full_name'], 'Agricultor');
    final avatarUrl = state.profile['avatar_url'];
    final lastActivity = asList(state.summary['activities']).firstOrNull;
    final lastReport = asList(state.summary['reports']).firstOrNull;
    final recordDates =
        [lastActivity?['performed_at'], lastReport?['observed_at']]
            .map((value) => DateTime.tryParse(stringOf(value)))
            .whereType<DateTime>()
            .toList()
          ..sort((a, b) => b.compareTo(a));
    final lastRecord = recordDates.firstOrNull;
    final days =
        lastRecord == null
            ? null
            : DateTime.now().difference(lastRecord).inDays.clamp(0, 99999);
    const avatarFallback = Icon(Icons.person_outline, size: 32);
    return RefreshIndicator(
      onRefresh: state.refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 10, 20, 90),
        children: [
          Text('Tu perfil', style: Theme.of(context).textTheme.headlineMedium),
          smallGap,
          ResponsiveSections(
            first: [
              Row(
                children: [
                  Container(
                    width: 68,
                    height: 68,
                    clipBehavior: Clip.antiAlias,
                    decoration: BoxDecoration(
                      color: context.agroColors.accent,
                      shape: BoxShape.circle,
                    ),
                    alignment: Alignment.center,
                    child:
                        avatarUrl is String
                            ? Image.network(
                              avatarUrl,
                              width: 68,
                              height: 68,
                              fit: BoxFit.cover,
                              errorBuilder: (_, __, ___) => avatarFallback,
                            )
                            : !state.profile.containsKey('avatar_url') &&
                                state.profile['avatar_path'] is String
                            ? SignedPhoto(
                              state.profile['avatar_path'] as String,
                              key: ValueKey(state.profile['avatar_path']),
                              height: 68,
                            )
                            : avatarFallback,
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          name,
                          style: Theme.of(context).textTheme.titleLarge,
                        ),
                        const SizedBox(height: 4),
                        Text(switch (state.profile['role']) {
                          'admin' => 'Administrador',
                          'agronomist' => 'Agrónomo',
                          _ => 'Agricultor',
                        }, style: TextStyle(color: context.agroColors.muted)),
                      ],
                    ),
                  ),
                  TextButton(
                    onPressed: () => pushPage(context, const EditProfilePage()),
                    child: const Text('Editar', style: TextStyle(fontSize: 12)),
                  ),
                ],
              ),
              const SizedBox(height: 22),
              Surface(
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${state.crops.length} cultivos',
                            style: Theme.of(context).textTheme.titleLarge,
                          ),
                          smallGap,
                          Text(
                            'Cada uno con su propia historia.',
                            style: TextStyle(
                              color: context.agroColors.muted,
                              fontSize: 12,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 12),
                    for (final crop in state.crops.take(3))
                      Padding(
                        padding: const EdgeInsets.only(left: 5),
                        child: ClipRRect(
                          borderRadius: BorderRadius.circular(10),
                          child: Image.asset(
                            'assets/images/${cropImage(crop)}',
                            width: 38,
                            height: 52,
                            fit: BoxFit.cover,
                          ),
                        ),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: 24),
              ActionRow(
                icon: Icons.edit_outlined,
                title: 'Editar mi perfil',
                subtitle: 'Nombre, foto y contacto',
                onTap: () => pushPage(context, const EditProfilePage()),
              ),
              gap,
              ActionRow(
                icon: Icons.grass_outlined,
                title: 'Mis parcelas',
                subtitle: 'Cambia o añade un cultivo',
                onTap: () => pushPage(context, const CropListPage()),
              ),
              if (state.crop case final crop?) ...[
                const SectionTitle('Seguimiento de mi parcela'),
                Surface(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      if (state.crops.length > 1)
                        DropdownButtonFormField<String>(
                          key: ValueKey(state.selectedCropId),
                          initialValue: state.selectedCropId,
                          isExpanded: true,
                          decoration: const InputDecoration(
                            labelText: 'Parcela activa',
                          ),
                          items: [
                            for (final item in state.crops)
                              DropdownMenuItem(
                                value: stringOf(item['id']),
                                child: Text(stringOf(item['name'])),
                              ),
                          ],
                          onChanged: (id) {
                            if (id != null) state.selectCrop(id);
                          },
                        )
                      else
                        Text(
                          stringOf(crop['name']),
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                      smallGap,
                      Text(
                        'Etapa · ${stageLabels[crop['stage']] ?? 'Por confirmar'}',
                      ),
                      Text(
                        lastActivity == null
                            ? 'Aún no hay labores registradas.'
                            : 'Última labor · ${dateLabel(lastActivity['performed_at'])}',
                      ),
                      Text(switch (days) {
                        null => 'Aún no hay registros.',
                        0 => 'Último registro · Hoy',
                        1 => 'Último registro · Hace 1 día',
                        _ => 'Último registro · Hace $days días',
                      }),
                    ],
                  ),
                ),
              ],
              const SectionTitle('Mi cuenta'),
              ActionRow(
                icon: Icons.badge_outlined,
                title: 'Modalidad de cuenta',
                subtitle:
                    state.profile['modality'] == 'premium'
                        ? 'Premium'
                        : 'Gratuita',
                onTap: () => pushPage(context, const ModalityPage()),
              ),
              const SectionTitle('Aprender'),
              ActionRow(
                icon: Icons.school_outlined,
                title: 'Capacitaciones',
                subtitle: 'Conocimientos útiles para tu campo',
                orange: true,
                onTap: () => pushPage(context, const CoursesPage()),
              ),
              ActionRow(
                icon: Icons.download_outlined,
                title: 'Biblioteca y guías descargadas',
                onTap:
                    () => pushPage(
                      context,
                      const ParcelServicePage(ParcelService.library),
                    ),
              ),
              if (state.crop != null)
                ActionRow(
                  icon: Icons.chat_outlined,
                  title: 'Soporte de la parcela',
                  onTap:
                      () => pushPage(
                        context,
                        const ParcelServicePage(ParcelService.support),
                      ),
                ),
            ],
            second: [
              const SectionTitle('Preferencias'),
              ActionRow(
                icon: Icons.notifications_none,
                title: 'Notificaciones',
                subtitle: 'Respuestas y novedades de tus registros',
                onTap: () => pushPage(context, const NotificationsPage()),
              ),
              gap,
              ActionRow(
                icon: Icons.settings_outlined,
                title: 'Configuración',
                subtitle: 'Preferencias, sincronización y acceso',
                onTap: () => pushPage(context, const SettingsPage()),
              ),
              gap,
              ActionRow(
                icon: Icons.help_outline,
                title: 'Ayuda para empezar',
                onTap: () => pushPage(context, const HelpPage()),
              ),
              gap,
              ActionRow(
                icon: Icons.privacy_tip_outlined,
                title: 'Tu información y privacidad',
                onTap: () => pushPage(context, const PrivacyPage()),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class EditProfilePage extends StatefulWidget {
  const EditProfilePage({super.key});
  @override
  State<EditProfilePage> createState() => _EditProfilePageState();
}

class _EditProfilePageState extends State<EditProfilePage> {
  final form = GlobalKey<FormState>();
  late final TextEditingController name;
  late final TextEditingController phone;
  String? avatar;
  String? avatarUrl;
  bool busy = false;
  String? error;
  @override
  void initState() {
    super.initState();
    final profile = context.read<AppState>().profile;
    name = TextEditingController(text: stringOf(profile['full_name']));
    phone = TextEditingController(text: stringOf(profile['phone']));
    avatar = profile['avatar_path'] as String?;
    avatarUrl = profile['avatar_url'] as String?;
  }

  @override
  void dispose() {
    name.dispose();
    phone.dispose();
    super.dispose();
  }

  Future<void> photo() async {
    final state = context.read<AppState>();
    try {
      final image = await ImagePicker().pickImage(
        source: ImageSource.gallery,
        maxHeight: 900,
        maxWidth: 900,
        imageQuality: 85,
      );
      if (image == null) return;
      if (mounted) setState(() => busy = true);
      final result = await state.api.upload(
        await image.readAsBytes(),
        image.name,
      );
      if (mounted) {
        setState(() {
          avatar = result['path'] as String;
          avatarUrl = result['signed_url'] as String?;
        });
      }
    } catch (failure) {
      if (mounted) setState(() => error = errorMessage(failure));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> save() async {
    if (!form.currentState!.validate()) return;
    setState(() {
      busy = true;
      error = null;
    });
    final state = context.read<AppState>();
    try {
      await state.api.patch('/me', {
        'full_name': name.text.trim(),
        'phone': phone.text.trim(),
        if (avatar != null) 'avatar_path': avatar,
      });
      await state.refresh();
      if (mounted) {
        showMessage(context, 'Perfil actualizado.');
        Navigator.pop(context);
      }
    } catch (failure) {
      if (mounted) setState(() => error = errorMessage(failure));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> changeEmail() async {
    if (busy) return;
    final state = context.read<AppState>();
    final formKey = GlobalKey<FormState>();
    var newEmail = '';
    final email = await showDialog<String>(
      context: context,
      builder:
          (dialog) => AlertDialog(
            title: const Text('Cambiar correo de acceso'),
            content: Form(
              key: formKey,
              child: TextFormField(
                keyboardType: TextInputType.emailAddress,
                decoration: const InputDecoration(labelText: 'Nuevo correo'),
                onChanged: (value) => newEmail = value.trim(),
                validator:
                    (_) =>
                        RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(newEmail)
                            ? null
                            : 'Escribe un correo válido.',
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(dialog),
                child: const Text('Cancelar'),
              ),
              FilledButton(
                onPressed: () {
                  if (formKey.currentState!.validate()) {
                    Navigator.pop(dialog, newEmail);
                  }
                },
                child: const Text('Solicitar cambio'),
              ),
            ],
          ),
    );
    if (!mounted || email == null) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await state.client.auth.updateUser(
        UserAttributes(email: email),
        emailRedirectTo:
            kIsWeb ? '${Uri.base.origin}/' : AppConfig.authRedirect,
      );
      if (mounted) {
        showMessage(
          context,
          'Revisa los mensajes de confirmación para cambiar tu correo.',
        );
      }
    } catch (failure) {
      if (mounted) setState(() => error = errorMessage(failure));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => AgroPage(
    title: 'Tu información personal',
    bottom: PrimaryButton(
      'Guardar cambios',
      orange: true,
      busy: busy,
      onPressed: save,
    ),
    child: Form(
      key: form,
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          if (avatarUrl != null)
            ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: Image.network(
                avatarUrl!,
                height: 160,
                fit: BoxFit.cover,
                errorBuilder:
                    (_, __, ___) => const SizedBox(
                      height: 160,
                      child: Icon(Icons.person_outline),
                    ),
              ),
            )
          else if (avatar != null)
            SignedPhoto(avatar!, key: ValueKey(avatar), height: 160)
          else
            Center(
              child: CircleAvatar(
                radius: 45,
                backgroundColor: context.agroColors.elevated,
                child: Icon(
                  Icons.person_outline,
                  color: context.agroColors.accent,
                  size: 46,
                ),
              ),
            ),
          gap,
          OutlinedButton.icon(
            onPressed: busy ? null : photo,
            icon: const Icon(Icons.add_a_photo_outlined),
            label: const Text('Cambiar foto'),
          ),
          const SizedBox(height: 28),
          formField('Nombre completo', name, required: true),
          formField(
            'Teléfono (opcional)',
            phone,
            keyboardType: TextInputType.phone,
          ),
          Surface(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Correo de la cuenta',
                  style: TextStyle(color: context.agroColors.muted),
                ),
                smallGap,
                Text(
                  context.read<AppState>().client.auth.currentUser?.email ?? '',
                ),
                TextButton(
                  onPressed: busy ? null : changeEmail,
                  child: const Text('Cambiar correo de acceso'),
                ),
              ],
            ),
          ),
          gap,
          ActionRow(
            icon: Icons.lock_outline,
            title: 'Cambiar contraseña',
            onTap:
                () => pushPage(context, const AuthPage(mode: AuthMode.reset)),
          ),
          if (error != null) ...[gap, ErrorPanel(error!)],
        ],
      ),
    ),
  );
}

class SettingsPage extends StatefulWidget {
  const SettingsPage({super.key});
  @override
  State<SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends State<SettingsPage> {
  bool saving = false;
  Future<void> preference(String key, bool value) async {
    setState(() => saving = true);
    final state = context.read<AppState>();
    try {
      await state.api.patch('/me', {
        'notification_preferences': {
          ...asJson(state.profile['notification_preferences']),
          key: value,
        },
      });
      await state.refresh();
    } catch (failure) {
      if (mounted) showMessage(context, errorMessage(failure));
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Future<void> signOut() async {
    final state = context.read<AppState>();
    if (state.queue.busy) {
      showMessage(context, 'Espera a que termine la sincronización.');
      return;
    }
    final yes = await confirmAction(
      context,
      title: 'Cerrar sesión',
      message:
          state.queue.count > 0
              ? 'Tienes ${state.queue.count} registro(s) sin sincronizar. Permanecerán pendientes en este dispositivo hasta que vuelvas a abrir esta cuenta.'
              : 'Podrás volver a entrar con tu correo y contraseña.',
      confirm: 'Cerrar sesión',
    );
    if (!yes) return;
    try {
      await state.signOut();
      if (mounted) Navigator.of(context).popUntil((route) => route.isFirst);
    } catch (failure) {
      if (mounted) showMessage(context, errorMessage(failure));
    }
  }

  Future<void> deleteAccount() async {
    final state = context.read<AppState>();
    final confirmation = TextEditingController();
    final yes = await showDialog<bool>(
      context: context,
      builder:
          (context) => AlertDialog(
            title: const Text('Eliminar mi cuenta'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text(
                  'Esta acción elimina tu cuenta y sus registros. Escribe ELIMINAR para confirmar. Exporta antes la información que quieras conservar.',
                ),
                gap,
                TextField(
                  controller: confirmation,
                  decoration: const InputDecoration(
                    labelText: 'Escribe ELIMINAR',
                  ),
                ),
              ],
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context, false),
                child: const Text('Cancelar'),
              ),
              TextButton(
                onPressed: () {
                  if (confirmation.text.trim() == 'ELIMINAR') {
                    Navigator.pop(context, true);
                  }
                },
                child: Text(
                  'Eliminar cuenta',
                  style: TextStyle(color: context.agroColors.error),
                ),
              ),
            ],
          ),
    );
    confirmation.dispose();
    if (yes != true) return;
    try {
      await state.api.delete('/me', {'confirmation': 'ELIMINAR'});
      await state.signOut(discardPending: true);
      if (mounted) Navigator.of(context).popUntil((route) => route.isFirst);
    } catch (failure) {
      if (mounted) showMessage(context, errorMessage(failure));
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final prefs = asJson(state.profile['notification_preferences']);
    return AgroPage(
      title: 'Configuración',
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          const SectionTitle('Apariencia'),
          Surface(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            child: SwitchListTile(
              value: state.darkMode,
              onChanged: state.setDarkMode,
              secondary: Icon(
                state.darkMode
                    ? Icons.dark_mode_outlined
                    : Icons.light_mode_outlined,
                color: context.agroColors.accent,
              ),
              title: const Text('Modo oscuro'),
            ),
          ),
          const SectionTitle('Notificaciones en la app'),
          Surface(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            child: SwitchListTile(
              value: prefs['reviews'] != false,
              onChanged:
                  saving ? null : (value) => preference('reviews', value),
              title: const Text('Revisiones agronómicas'),
              subtitle: const Text('Respuestas de reportes y planes'),
            ),
          ),
          smallGap,
          Text(
            'Las respuestas también se conservan en el historial de cada cultivo.',
            style: TextStyle(color: context.agroColors.muted, fontSize: 12),
          ),
          const SectionTitle('Tus registros'),
          ActionRow(
            icon: Icons.sync,
            title: 'Sincronización',
            subtitle:
                state.queue.count == 0
                    ? 'Sin registros pendientes en este dispositivo'
                    : '${state.queue.count} registro(s) pendiente(s)',
            orange: state.queue.count > 0,
            onTap: () => pushPage(context, const SyncPage()),
          ),
          const SectionTitle('Acceso y privacidad'),
          ActionRow(
            icon: Icons.lock_outline,
            title: 'Cambiar contraseña',
            onTap:
                () => pushPage(context, const AuthPage(mode: AuthMode.reset)),
          ),
          gap,
          ActionRow(
            icon: Icons.privacy_tip_outlined,
            title: 'Información de privacidad',
            onTap: () => pushPage(context, const PrivacyPage()),
          ),
          gap,
          OutlinedButton.icon(
            onPressed: signOut,
            icon: const Icon(Icons.logout),
            label: const Text('Cerrar sesión'),
          ),
          gap,
          TextButton(
            onPressed: deleteAccount,
            child: Text(
              'Eliminar mi cuenta',
              style: TextStyle(color: context.agroColors.error),
            ),
          ),
          const SizedBox(height: 20),
          Text(
            'AgroCIC · 1.0.0',
            textAlign: TextAlign.center,
            style: TextStyle(color: context.agroColors.muted, fontSize: 12),
          ),
        ],
      ),
    );
  }
}

class SyncPage extends StatelessWidget {
  const SyncPage({super.key});
  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final queue = state.queue;
    return AgroPage(
      title: 'Sincronización',
      subtitle:
          'Los registros locales se envían con su identificador original para evitar duplicados.',
      bottom: PrimaryButton(
        'Sincronizar ahora',
        icon: Icons.sync,
        busy: queue.busy,
        onPressed: state.sync,
      ),
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          if (queue.storageError != null) ...[
            ErrorPanel(queue.storageError!),
            gap,
          ],
          if (queue.items.isEmpty)
            const EmptyState(
              title: 'Todo está al día',
              message: 'No quedan registros pendientes en este dispositivo.',
              icon: Icons.cloud_done_outlined,
            ),
          for (final item in queue.items) ...[
            Surface(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const StatusPill('Pendiente de envío', orange: true),
                  gap,
                  Text(
                    stringOf(asJson(item['body'])['title']),
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  smallGap,
                  Text(
                    dateLabel(item['created_at']),
                    style: TextStyle(color: context.agroColors.muted),
                  ),
                  if (item['error'] != null) ...[
                    gap,
                    Text(
                      item['error'] as String,
                      style: TextStyle(color: context.agroColors.error),
                    ),
                  ],
                  TextButton.icon(
                    onPressed:
                        queue.busy
                            ? null
                            : () async {
                              final approved = await confirmAction(
                                context,
                                title: 'Descartar registro local',
                                message:
                                    'Este registro pendiente se eliminará de este dispositivo.',
                                confirm: 'Descartar',
                              );
                              if (approved) {
                                try {
                                  await queue.discard(item['id'] as String);
                                } catch (failure) {
                                  if (context.mounted) {
                                    showMessage(context, errorMessage(failure));
                                  }
                                }
                              }
                            },
                    icon: const Icon(Icons.delete_outline),
                    label: const Text('Descartar'),
                  ),
                ],
              ),
            ),
            gap,
          ],
          Text(
            'La sincronización se intenta al volver a la app y también puedes iniciarla desde aquí. Las fotografías adjuntas pueden tardar más.',
            style: TextStyle(color: context.agroColors.muted),
          ),
        ],
      ),
    );
  }
}

class NotificationsPage extends StatelessWidget {
  const NotificationsPage({super.key});
  @override
  Widget build(BuildContext context) {
    final api = context.read<AppState>().api;
    return AgroPage(
      title: 'Tus notificaciones',
      child: RemoteBody(
        load: () => api.get('/notifications'),
        builder: (data, reload) {
          final items = asList(data);
          return ListView(
            padding: const EdgeInsets.all(20),
            children: [
              if (items.isEmpty)
                const EmptyState(
                  title: 'No hay novedades por ahora',
                  message:
                      'Aquí aparecerán las respuestas y avisos de tus cultivos.',
                  icon: Icons.notifications_none,
                ),
              for (final item in items) ...[
                Surface(
                  onTap: () async {
                    try {
                      await api.patch('/notifications/${item['id']}/read', {});
                      if (!context.mounted) return;
                      final reportId = asJson(item['data'])['report_id'];
                      if (reportId is String) {
                        await pushPage(context, ReportDetailPage(id: reportId));
                      }
                      reload();
                    } catch (failure) {
                      if (context.mounted) {
                        showMessage(context, errorMessage(failure));
                      }
                    }
                  },
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(
                            item['read_at'] == null
                                ? Icons.notifications_active_outlined
                                : Icons.notifications_none,
                            color:
                                item['read_at'] == null
                                    ? context.agroColors.orange
                                    : context.agroColors.muted,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Text(
                              stringOf(item['title'], 'Novedad de tu cultivo'),
                              style: Theme.of(context).textTheme.titleMedium,
                            ),
                          ),
                        ],
                      ),
                      gap,
                      Text(stringOf(item['body'] ?? item['message'])),
                      smallGap,
                      Text(
                        dateLabel(item['created_at']),
                        style: TextStyle(
                          color: context.agroColors.muted,
                          fontSize: 12,
                        ),
                      ),
                    ],
                  ),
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

class HelpPage extends StatelessWidget {
  const HelpPage({super.key});
  @override
  Widget build(BuildContext context) => AgroPage(
    title: 'Tu campo, paso a paso',
    child: ListView(
      padding: const EdgeInsets.all(20),
      children: const [
        ActionRow(
          icon: Icons.add_circle_outline,
          title: '1. Registra un cultivo',
          subtitle:
              'Elige la especie y nombra la parcela. Puedes completar los demás datos después.',
          trailing: SizedBox.shrink(),
        ),
        gap,
        ActionRow(
          icon: Icons.photo_camera_outlined,
          title: '2. Cuéntanos qué observas',
          subtitle:
              'Añade una foto y describe lo que ves. No necesitas conocer el diagnóstico.',
          trailing: SizedBox.shrink(),
        ),
        gap,
        ActionRow(
          icon: Icons.calendar_today_outlined,
          title: '3. Organiza tus labores',
          subtitle: 'Anota las tareas y confirma lo que realmente realizaste.',
          trailing: SizedBox.shrink(),
        ),
        gap,
        ActionRow(
          icon: Icons.people_outline,
          title: '4. Consulta una revisión',
          subtitle:
              'Las respuestas de los agrónomos aparecen en tus reportes y planes.',
          trailing: SizedBox.shrink(),
        ),
        gap,
        Surface(
          child: Text(
            'Cada cultivo tiene su propio historial. El selector de Inicio te permite cambiar entre parcelas sin mezclar sus registros.',
          ),
        ),
      ],
    ),
  );
}
