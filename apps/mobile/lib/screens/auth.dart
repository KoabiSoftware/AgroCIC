import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../core/api.dart';
import '../core/app_state.dart';
import '../core/config.dart';
import '../core/theme.dart';
import '../widgets/ui.dart';

class WelcomePage extends StatelessWidget {
  const WelcomePage({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
    body: LayoutBuilder(
      builder:
          (context, viewport) => Stack(
            children: [
              Positioned(
                top: 0,
                left: 0,
                right: 0,
                height: viewport.maxHeight * .64,
                child: Image.asset(
                  'assets/images/farmer.webp',
                  fit: BoxFit.cover,
                  alignment: const Alignment(.15, -.5),
                ),
              ),
              Positioned.fill(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      stops: const [0, .24, .57, .76],
                      colors: [
                        context.agroColors.background.withValues(alpha: .2),
                        Colors.transparent,
                        context.agroColors.background,
                        context.agroColors.background,
                      ],
                    ),
                  ),
                ),
              ),
              SafeArea(
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 600),
                    child: LayoutBuilder(
                      builder:
                          (context, constraints) => SingleChildScrollView(
                            child: ConstrainedBox(
                              constraints: BoxConstraints(
                                minHeight: constraints.maxHeight,
                              ),
                              child: Padding(
                                padding: const EdgeInsets.all(24),
                                child: Column(
                                  mainAxisAlignment:
                                      MainAxisAlignment.spaceBetween,
                                  crossAxisAlignment:
                                      CrossAxisAlignment.stretch,
                                  children: [
                                    Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        const Brand(),
                                        SizedBox(
                                          height: (constraints.maxHeight * .30)
                                              .clamp(135.0, 260.0),
                                        ),
                                        Row(
                                          children: [
                                            Icon(
                                              Icons.eco_outlined,
                                              color: context.agroColors.accent,
                                              size: 32,
                                            ),
                                            SizedBox(width: 15),
                                            Icon(
                                              Icons.grass_outlined,
                                              color: context.agroColors.accent,
                                              size: 32,
                                            ),
                                            SizedBox(width: 15),
                                            Icon(
                                              Icons.spa_outlined,
                                              color: context.agroColors.accent,
                                              size: 32,
                                            ),
                                          ],
                                        ),
                                        gap,
                                        Text.rich(
                                          TextSpan(
                                            children: [
                                              TextSpan(text: 'Tu campo,\n'),
                                              TextSpan(
                                                text: 'en tus manos.',
                                                style: TextStyle(
                                                  color:
                                                      context.agroColors.accent,
                                                ),
                                              ),
                                            ],
                                          ),
                                          style: Theme.of(
                                            context,
                                          ).textTheme.headlineLarge?.copyWith(
                                            fontSize: (constraints.maxWidth *
                                                    .105)
                                                .clamp(32.0, 46.0),
                                            height: 1.03,
                                          ),
                                        ),
                                        const SizedBox(height: 14),
                                        Text(
                                          'Cada cultivo, su propio espacio.',
                                          style: TextStyle(
                                            color: context.agroColors.muted,
                                            fontSize: 17,
                                          ),
                                        ),
                                        const SizedBox(height: 22),
                                        Wrap(
                                          spacing: 9,
                                          runSpacing: 9,
                                          children: [
                                            for (final entry in const [
                                              ('Cacao', 'cacao.webp'),
                                              ('Café', 'cafe.webp'),
                                              ('Maíz y más', 'maiz.webp'),
                                            ])
                                              Container(
                                                padding:
                                                    const EdgeInsets.fromLTRB(
                                                      7,
                                                      7,
                                                      12,
                                                      7,
                                                    ),
                                                decoration: BoxDecoration(
                                                  color:
                                                      context
                                                          .agroColors
                                                          .surface,
                                                  border: Border.all(
                                                    color:
                                                        context
                                                            .agroColors
                                                            .border,
                                                  ),
                                                  borderRadius:
                                                      BorderRadius.circular(18),
                                                ),
                                                child: Row(
                                                  mainAxisSize:
                                                      MainAxisSize.min,
                                                  children: [
                                                    ClipOval(
                                                      child: Image.asset(
                                                        'assets/images/${entry.$2}',
                                                        width: 27,
                                                        height: 27,
                                                        fit: BoxFit.cover,
                                                      ),
                                                    ),
                                                    const SizedBox(width: 7),
                                                    Text(
                                                      entry.$1,
                                                      style: const TextStyle(
                                                        fontSize: 12,
                                                        fontWeight:
                                                            FontWeight.w600,
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                              ),
                                          ],
                                        ),
                                        const SizedBox(height: 26),
                                      ],
                                    ),
                                    Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.stretch,
                                      children: [
                                        PrimaryButton(
                                          'Crear cuenta',
                                          orange: true,
                                          onPressed:
                                              () => pushPage(
                                                context,
                                                const AuthPage(
                                                  mode: AuthMode.register,
                                                ),
                                              ),
                                        ),
                                        const SizedBox(height: 12),
                                        OutlinedButton(
                                          onPressed:
                                              () => pushPage(
                                                context,
                                                const AuthPage(
                                                  mode: AuthMode.login,
                                                ),
                                              ),
                                          child: const Text('Iniciar sesión'),
                                        ),
                                        const SizedBox(height: 19),
                                        Text(
                                          'Centro de Inteligencia del Cultivo',
                                          textAlign: TextAlign.center,
                                          style: TextStyle(
                                            color: context.agroColors.muted,
                                            fontSize: 12,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                    ),
                  ),
                ),
              ),
            ],
          ),
    ),
  );
}

enum AuthMode { login, register, forgot, reset }

class AuthPage extends StatefulWidget {
  const AuthPage({super.key, required this.mode});
  final AuthMode mode;
  @override
  State<AuthPage> createState() => _AuthPageState();
}

class _AuthPageState extends State<AuthPage> {
  StreamSubscription<AuthState>? _authEvents;
  final form = GlobalKey<FormState>();
  final name = TextEditingController();
  final email = TextEditingController();
  final password = TextEditingController();
  final confirmation = TextEditingController();
  bool busy = false;
  bool obscure = true;
  bool accepted = false;
  String? error;
  String? success;
  String get title => switch (widget.mode) {
    AuthMode.login => 'Bienvenido de nuevo',
    AuthMode.register => 'Empecemos por ti',
    AuthMode.forgot => 'Recupera tu acceso',
    AuthMode.reset => 'Elige tu nueva contraseña',
  };
  String get action => switch (widget.mode) {
    AuthMode.login => 'Iniciar sesión',
    AuthMode.register => 'Crear cuenta',
    AuthMode.forgot => 'Enviar enlace',
    AuthMode.reset => 'Guardar contraseña',
  };

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _authEvents ??= context
        .read<AppState>()
        .client
        .auth
        .onAuthStateChange
        .listen((event) {
          if (event.session != null &&
              (widget.mode == AuthMode.login ||
                  widget.mode == AuthMode.register)) {
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (mounted) {
                Navigator.of(context).popUntil((route) => route.isFirst);
              }
            });
          }
        });
  }

  String get redirect =>
      kIsWeb ? '${Uri.base.origin}/' : AppConfig.authRedirect;

  Future<void> resend() async {
    if (busy || email.text.trim().isEmpty) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await context.read<AppState>().client.auth.resend(
        type: OtpType.signup,
        email: email.text.trim(),
        emailRedirectTo: redirect,
      );
      if (mounted) {
        showMessage(
          context,
          'Solicitamos un nuevo correo de confirmación. Revisa también spam.',
        );
      }
    } catch (failure) {
      if (mounted) setState(() => error = errorMessage(failure));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  void dispose() {
    _authEvents?.cancel();
    name.dispose();
    email.dispose();
    password.dispose();
    confirmation.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    if (!form.currentState!.validate()) return;
    if (widget.mode == AuthMode.register && !accepted) {
      setState(
        () => error = 'Acepta la información de privacidad para continuar.',
      );
      return;
    }
    setState(() {
      busy = true;
      error = null;
      success = null;
    });
    final state = context.read<AppState>();
    final auth = state.client.auth;
    try {
      switch (widget.mode) {
        case AuthMode.login:
          await auth.signInWithPassword(
            email: email.text.trim(),
            password: password.text,
          );
          await state.refresh();
          if (mounted) Navigator.of(context).popUntil((route) => route.isFirst);
        case AuthMode.register:
          final result = await auth.signUp(
            email: email.text.trim(),
            password: password.text,
            data: {'full_name': name.text.trim()},
            emailRedirectTo: redirect,
          );
          if (result.session != null) {
            await state.refresh();
            if (mounted) {
              Navigator.of(context).popUntil((route) => route.isFirst);
            }
          } else if (mounted) {
            setState(
              () =>
                  success =
                      'Tu cuenta fue registrada. Abre el enlace de confirmación en este teléfono y vuelve a AgroCIC. Si el navegador muestra un error después, intenta iniciar sesión: el correo puede haber quedado confirmado.',
            );
          }
        case AuthMode.forgot:
          await auth.resetPasswordForEmail(
            email.text.trim(),
            redirectTo: redirect,
          );
          if (mounted) {
            setState(
              () =>
                  success =
                      'Si el correo corresponde a una cuenta, recibirás un enlace para cambiar tu contraseña.',
            );
          }
        case AuthMode.reset:
          await auth.updateUser(UserAttributes(password: password.text));
          state.recoveringPassword = false;
          await state.refresh();
          if (mounted) {
            showMessage(context, 'Contraseña actualizada.');
            Navigator.of(context).popUntil((route) => route.isFirst);
          }
      }
    } catch (failure) {
      if (mounted) setState(() => error = errorMessage(failure));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Brand(small: true)),
    body: SafeArea(
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 500),
          child: Form(
            key: form,
            child: ListView(
              padding: const EdgeInsets.all(20),
              children: [
                if (widget.mode == AuthMode.register) ...[
                  ClipRRect(
                    borderRadius: BorderRadius.circular(21),
                    child: Image.asset(
                      'assets/images/cacao.webp',
                      height: 155,
                      width: double.infinity,
                      fit: BoxFit.cover,
                    ),
                  ),
                  const SizedBox(height: 22),
                ],
                if (widget.mode == AuthMode.forgot) ...[
                  Center(
                    child: CircleAvatar(
                      radius: 41,
                      backgroundColor: context.agroColors.elevated,
                      child: Icon(
                        Icons.mail_outline,
                        color: context.agroColors.accent,
                        size: 39,
                      ),
                    ),
                  ),
                  const SizedBox(height: 22),
                ],
                Text(title, style: Theme.of(context).textTheme.headlineMedium),
                smallGap,
                Text(
                  switch (widget.mode) {
                    AuthMode.register => 'Después podrás agregar tus cultivos.',
                    AuthMode.forgot =>
                      'Te enviaremos un enlace para crear una contraseña nueva.',
                    _ => 'Continúa con el cuidado de tus cultivos.',
                  },
                  style: TextStyle(
                    color: context.agroColors.muted,
                    fontSize: 15,
                  ),
                ),
                const SizedBox(height: 28),
                if (widget.mode == AuthMode.register)
                  formField(
                    'Nombre completo',
                    name,
                    required: true,
                    icon: Icons.person_outline,
                    autofillHints: const [AutofillHints.name],
                  ),
                if (widget.mode != AuthMode.reset)
                  formField(
                    'Correo electrónico',
                    email,
                    required: true,
                    icon: Icons.mail_outline,
                    autofillHints: const [AutofillHints.email],
                    keyboardType: TextInputType.emailAddress,
                    validator:
                        (value) =>
                            value != null &&
                                    RegExp(
                                      r'^[^\s@]+@[^\s@]+\.[^\s@]+$',
                                    ).hasMatch(value.trim())
                                ? null
                                : 'Escribe un correo válido.',
                  ),
                if (widget.mode != AuthMode.forgot) ...[
                  TextFormField(
                    controller: password,
                    obscureText: obscure,
                    autofillHints:
                        widget.mode == AuthMode.login
                            ? const [AutofillHints.password]
                            : const [AutofillHints.newPassword],
                    decoration: InputDecoration(
                      labelText:
                          widget.mode == AuthMode.reset
                              ? 'Nueva contraseña'
                              : 'Contraseña',
                      prefixIcon: Icon(
                        Icons.lock_outline,
                        color: context.agroColors.accent,
                      ),
                      suffixIcon: IconButton(
                        tooltip:
                            obscure
                                ? 'Mostrar contraseña'
                                : 'Ocultar contraseña',
                        icon: Icon(
                          obscure
                              ? Icons.visibility_outlined
                              : Icons.visibility_off_outlined,
                        ),
                        onPressed: () => setState(() => obscure = !obscure),
                      ),
                    ),
                    validator:
                        (value) =>
                            (value?.length ?? 0) <
                                    (widget.mode == AuthMode.login ? 1 : 8)
                                ? (widget.mode == AuthMode.login
                                    ? 'Escribe tu contraseña.'
                                    : 'Usa al menos 8 caracteres.')
                                : null,
                  ),
                  gap,
                ],
                if (widget.mode == AuthMode.reset)
                  formField(
                    'Repite la contraseña',
                    confirmation,
                    validator:
                        (value) =>
                            value == password.text
                                ? null
                                : 'Las contraseñas no coinciden.',
                  ),
                if (widget.mode == AuthMode.login)
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton(
                      onPressed:
                          () => pushPage(
                            context,
                            const AuthPage(mode: AuthMode.forgot),
                          ),
                      child: const Text('Olvidé mi contraseña'),
                    ),
                  ),
                if (widget.mode == AuthMode.register) ...[
                  CheckboxListTile(
                    value: accepted,
                    contentPadding: EdgeInsets.zero,
                    controlAffinity: ListTileControlAffinity.leading,
                    onChanged:
                        (value) => setState(() => accepted = value ?? false),
                    title: const Text(
                      'He leído la información de privacidad.',
                      style: TextStyle(fontSize: 14),
                    ),
                  ),
                  TextButton(
                    onPressed: () => pushPage(context, const PrivacyPage()),
                    child: const Text('Leer información de privacidad'),
                  ),
                  gap,
                ],
                if (error != null) ...[ErrorPanel(error!), gap],
                if (success != null) ...[
                  Surface(
                    color: context.agroColors.green.withValues(alpha: .1),
                    child: Text(success!),
                  ),
                  gap,
                ],
                if (!(widget.mode == AuthMode.register && success != null))
                  PrimaryButton(
                    action,
                    busy: busy,
                    orange: true,
                    onPressed: submit,
                  ),
                if (widget.mode == AuthMode.login) ...[
                  const SizedBox(height: 24),
                  TextButton(
                    onPressed:
                        () => pushPage(
                          context,
                          const AuthPage(mode: AuthMode.register),
                        ),
                    child: const Text('¿Aún no tienes cuenta? Crear cuenta'),
                  ),
                ],
                if (success != null && widget.mode == AuthMode.register) ...[
                  OutlinedButton.icon(
                    onPressed: busy ? null : resend,
                    icon: const Icon(Icons.mark_email_read_outlined),
                    label: const Text('Reenviar confirmación'),
                  ),
                  if (!kReleaseMode) ...[
                    smallGap,
                    Text(
                      'Si el correo abre localhost, falta autorizar io.agrocic.app://login-callback/ en Supabase → Authentication → URL Configuration.',
                      style: TextStyle(
                        color: context.agroColors.muted,
                        fontSize: 12,
                      ),
                    ),
                  ],
                  TextButton(
                    onPressed:
                        () => Navigator.of(context).pushReplacement(
                          MaterialPageRoute<void>(
                            builder:
                                (_) => const AuthPage(mode: AuthMode.login),
                          ),
                        ),
                    child: const Text('Ir a iniciar sesión'),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

class PrivacyPage extends StatelessWidget {
  const PrivacyPage({super.key});
  @override
  Widget build(BuildContext context) => AgroPage(
    title: 'Tu información',
    child: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Surface(
          child: Text(
            'AgroCIC utiliza tus datos de cuenta y los registros de tus cultivos para mostrar tu información, organizar labores y gestionar revisiones agronómicas. Las fotografías y archivos se guardan con acceso restringido.',
          ),
        ),
        gap,
        Surface(
          child: Text(
            'La cámara, la galería y la ubicación sólo se utilizan cuando eliges compartir esos datos. Puedes usar una ubicación aproximada o completar la parcela más adelante.',
          ),
        ),
        gap,
        Surface(
          child: Text(
            'Los registros pendientes de sincronización permanecen en este dispositivo. Si cierras sesión, se te pedirá confirmar su eliminación. La eliminación de tu cuenta se solicita desde Configuración.',
          ),
        ),
        gap,
        Text(
          'Puedes gestionar tu información y solicitar la eliminación de tu cuenta desde Perfil → Configuración.',
          style: TextStyle(color: context.agroColors.muted),
        ),
      ],
    ),
  );
}
