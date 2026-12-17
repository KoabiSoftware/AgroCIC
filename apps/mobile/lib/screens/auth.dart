import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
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
  Widget build(BuildContext context) {
    final colors = context.agroColors;
    return Scaffold(
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, box) {
            final compact =
                box.maxHeight < 690 ||
                MediaQuery.textScalerOf(context).scale(16) > 19;
            final photoHeight = (box.maxHeight * (compact ? .34 : .45)).clamp(
              140.0,
              410.0,
            );
            return Center(
              child: SingleChildScrollView(
                padding: const EdgeInsets.symmetric(
                  horizontal: fieldInset,
                  vertical: 12,
                ),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 510),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Stack(
                        alignment: Alignment.bottomCenter,
                        children: [
                          Padding(
                            padding: const EdgeInsets.only(bottom: 30),
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(28),
                              child: Image.asset(
                                'assets/images/farmer.webp',
                                width: double.infinity,
                                height: photoHeight,
                                alignment: const Alignment(.1, -.45),
                                fit: BoxFit.cover,
                                excludeFromSemantics: true,
                              ),
                            ),
                          ),
                          Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              for (final image in const [
                                'cacao.webp',
                                'cafe.webp',
                                'maiz.webp',
                              ])
                                Padding(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 4,
                                  ),
                                  child: CircleAvatar(
                                    radius: 32,
                                    backgroundColor: colors.background,
                                    child: ClipOval(
                                      child: Image.asset(
                                        'assets/images/$image',
                                        width: 56,
                                        height: 56,
                                        fit: BoxFit.cover,
                                        excludeFromSemantics: true,
                                      ),
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ],
                      ),
                      smallGap,
                      Text(
                        'Cacao   ·   Café   ·   Maíz y más',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          color: colors.muted,
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      SizedBox(height: compact ? 14 : 24),
                      Text.rich(
                        TextSpan(
                          children: [
                            const TextSpan(text: 'Tu campo,\n'),
                            TextSpan(
                              text: 'en tus manos.',
                              style: TextStyle(color: colors.accent),
                            ),
                          ],
                        ),
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontWeight: FontWeight.w900,
                          letterSpacing: -1.25,
                          height: 1.04,
                          fontSize: compact ? 31 : 39,
                        ),
                      ),
                      smallGap,
                      Text(
                        'Cada cultivo, su propio espacio.',
                        textAlign: TextAlign.center,
                        style: TextStyle(color: colors.muted, fontSize: 15),
                      ),
                      SizedBox(height: compact ? 18 : 30),
                      PrimaryButton(
                        'Iniciar sesión',
                        onPressed:
                            () => pushPage(
                              context,
                              const AuthPage(mode: AuthMode.login),
                            ),
                      ),
                      const SizedBox(height: 10),
                      OutlinedButton(
                        onPressed:
                            () => pushPage(
                              context,
                              const AuthPage(mode: AuthMode.register),
                            ),
                        child: const Text('Crear cuenta'),
                      ),
                    ],
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );
  }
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
  late AuthMode mode = widget.mode;
  var form = GlobalKey<FormState>();
  final name = TextEditingController();
  final email = TextEditingController();
  final password = TextEditingController();
  final confirmation = TextEditingController();
  bool busy = false;
  bool obscure = true;
  bool accepted = false;
  String? error;
  String? success;
  String get title => switch (mode) {
    AuthMode.login => 'Tu campo te espera',
    AuthMode.register => 'Tu campo empieza aquí',
    AuthMode.forgot => 'Recupera tu acceso',
    AuthMode.reset => 'Elige tu nueva contraseña',
  };
  String get action => switch (mode) {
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
              (mode == AuthMode.login || mode == AuthMode.register)) {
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
    if (mode == AuthMode.register && !accepted) {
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
      switch (mode) {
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

  void selectMode(AuthMode next) {
    if (busy || next == mode) return;
    FocusScope.of(context).unfocus();
    setState(() {
      form = GlobalKey<FormState>();
      mode = next;
      password.clear();
      confirmation.clear();
      obscure = true;
      accepted = false;
      error = null;
      success = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    final keyboard = MediaQuery.viewInsetsOf(context).bottom > 0;
    final access = mode == AuthMode.login || mode == AuthMode.register;
    final colors = context.agroColors;
    return Scaffold(
      backgroundColor: colors.surface,
      body: SafeArea(
        top: keyboard,
        child: LayoutBuilder(
          builder: (context, box) {
            final compact =
                box.maxHeight < 700 ||
                MediaQuery.textScalerOf(context).scale(16) > 19;
            final top = keyboard ? 0.0 : MediaQuery.paddingOf(context).top;
            final photoHeight =
                keyboard
                    ? (Navigator.canPop(context) ? 48.0 : 0.0)
                    : (box.maxHeight - (compact ? 480 : 488)).clamp(
                      top + 76,
                      354.0 + top,
                    );
            final overlap = keyboard ? 0.0 : 24.0;
            return SingleChildScrollView(
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              child: Stack(
                children: [
                  if (!keyboard)
                    AnnotatedRegion<SystemUiOverlayStyle>(
                      value: SystemUiOverlayStyle.light.copyWith(
                        statusBarColor: Colors.transparent,
                      ),
                      child: Image.asset(
                        'assets/images/auth-coffee-sunrise.webp',
                        width: double.infinity,
                        height: photoHeight + overlap,
                        fit: BoxFit.cover,
                        alignment: const Alignment(0, -.15),
                        excludeFromSemantics: true,
                      ),
                    ),
                  if (Navigator.canPop(context))
                    Positioned(
                      top: top + (keyboard ? 0 : 6),
                      left: fieldInset,
                      child: BackButton(
                        style: IconButton.styleFrom(
                          backgroundColor: colors.surface,
                          foregroundColor: colors.text,
                        ),
                      ),
                    ),
                  Padding(
                    padding: EdgeInsets.only(top: photoHeight),
                    child: Container(
                      constraints: BoxConstraints(
                        minHeight: (box.maxHeight - photoHeight).clamp(
                          0.0,
                          double.infinity,
                        ),
                      ),
                      decoration: BoxDecoration(
                        color: colors.surface,
                        borderRadius: BorderRadius.vertical(
                          top: Radius.circular(overlap),
                        ),
                      ),
                      alignment: Alignment.center,
                      padding: EdgeInsets.symmetric(
                        horizontal: compact ? 16 : 20,
                        vertical: keyboard ? 8 : (compact ? 16 : 24),
                      ),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 452),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            if (!keyboard) ...[
                              Text(
                                title,
                                textAlign: TextAlign.center,
                                style: Theme.of(
                                  context,
                                ).textTheme.headlineSmall?.copyWith(
                                  fontWeight: FontWeight.w800,
                                  letterSpacing: -.5,
                                  height: 1.15,
                                ),
                              ),
                              if (!access) ...[
                                smallGap,
                                Text(
                                  mode == AuthMode.forgot
                                      ? 'Te enviaremos un enlace para crear una contraseña nueva.'
                                      : 'Usa una contraseña de al menos 8 caracteres.',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(color: colors.muted),
                                ),
                              ],
                              SizedBox(height: compact ? 14 : 20),
                            ],
                            if (access) ...[
                              Material(
                                color: colors.elevated,
                                borderRadius: BorderRadius.circular(18),
                                child: Padding(
                                  padding: const EdgeInsets.all(4),
                                  child: Row(
                                    children: [
                                      for (final entry in const [
                                        (AuthMode.login, 'Iniciar sesión'),
                                        (AuthMode.register, 'Crear cuenta'),
                                      ])
                                        Expanded(
                                          child: Semantics(
                                            selected: entry.$1 == mode,
                                            child: TextButton(
                                              style: TextButton.styleFrom(
                                                padding:
                                                    const EdgeInsets.symmetric(
                                                      horizontal: 6,
                                                      vertical: 10,
                                                    ),
                                                minimumSize: const Size(0, 44),
                                                tapTargetSize:
                                                    MaterialTapTargetSize
                                                        .shrinkWrap,
                                                backgroundColor:
                                                    entry.$1 == mode
                                                        ? colors.surface
                                                        : Colors.transparent,
                                                foregroundColor:
                                                    entry.$1 == mode
                                                        ? colors.accent
                                                        : colors.muted,
                                                shape: RoundedRectangleBorder(
                                                  borderRadius:
                                                      BorderRadius.circular(14),
                                                ),
                                              ),
                                              onPressed:
                                                  busy
                                                      ? null
                                                      : () =>
                                                          selectMode(entry.$1),
                                              child: Text(
                                                entry.$2,
                                                textAlign: TextAlign.center,
                                                style: TextStyle(
                                                  fontWeight:
                                                      entry.$1 == mode
                                                          ? FontWeight.w800
                                                          : FontWeight.w500,
                                                ),
                                              ),
                                            ),
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                              ),
                              gap,
                            ],

                            accessForm(context),
                          ],
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            );
          },
        ),
      ),
    );
  }

  Widget accessForm(BuildContext context) => Form(
    key: form,
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (mode == AuthMode.register)
          formField(
            'Nombre completo',
            name,
            required: true,
            icon: Icons.person_outline,
            autofillHints: const [AutofillHints.name],
          ),
        if (mode != AuthMode.reset)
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
        if (mode != AuthMode.forgot) ...[
          TextFormField(
            controller: password,
            obscureText: obscure,
            autofillHints:
                mode == AuthMode.login
                    ? const [AutofillHints.password]
                    : const [AutofillHints.newPassword],
            decoration: InputDecoration(
              labelText:
                  mode == AuthMode.reset ? 'Nueva contraseña' : 'Contraseña',
              prefixIcon: Icon(
                Icons.lock_outline,
                color: context.agroColors.accent,
              ),
              suffixIcon: IconButton(
                tooltip: obscure ? 'Mostrar contraseña' : 'Ocultar contraseña',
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
                    (value?.length ?? 0) < (mode == AuthMode.login ? 1 : 8)
                        ? (mode == AuthMode.login
                            ? 'Escribe tu contraseña.'
                            : 'Usa al menos 8 caracteres.')
                        : null,
          ),
          if (mode == AuthMode.reset) gap,
        ],
        if (mode == AuthMode.reset)
          formField(
            'Repite la contraseña',
            confirmation,
            validator:
                (value) =>
                    value == password.text
                        ? null
                        : 'Las contraseñas no coinciden.',
          ),
        if (mode == AuthMode.login) gap,
        if (mode == AuthMode.register) ...[
          Row(
            children: [
              Checkbox(
                value: accepted,
                onChanged:
                    busy ? null : (v) => setState(() => accepted = v ?? false),
                semanticLabel: 'Acepto la información de privacidad',
              ),
              Expanded(
                child: TextButton(
                  style: TextButton.styleFrom(
                    padding: EdgeInsets.zero,
                    alignment: Alignment.centerLeft,
                  ),
                  onPressed: () => pushPage(context, const PrivacyPage()),
                  child: const Text(
                    'He leído la información de privacidad.',
                    style: TextStyle(decoration: TextDecoration.underline),
                  ),
                ),
              ),
            ],
          ),
          smallGap,
        ],
        if (error != null) ...[ErrorPanel(error!), gap],
        if (success != null) ...[
          Surface(
            color: context.agroColors.green.withValues(alpha: .1),
            child: Text(success!),
          ),
          gap,
        ],
        if (!(mode == AuthMode.register && success != null))
          PrimaryButton(action, busy: busy, onPressed: submit),
        if (mode == AuthMode.login)
          TextButton(
            onPressed:
                busy
                    ? null
                    : () => pushPage(
                      context,
                      const AuthPage(mode: AuthMode.forgot),
                    ),
            child: const Text('Olvidé mi contraseña'),
          ),
        if (success != null && mode == AuthMode.register) ...[
          OutlinedButton.icon(
            onPressed: busy ? null : resend,
            icon: const Icon(Icons.mark_email_read_outlined),
            label: const Text('Reenviar confirmación'),
          ),
          if (!kReleaseMode) ...[
            smallGap,
            Text(
              'Si el correo abre localhost, falta autorizar io.agrocic.app://login-callback/ en Supabase → Authentication → URL Configuration.',
              style: TextStyle(color: context.agroColors.muted, fontSize: 12),
            ),
          ],
          TextButton(
            onPressed:
                () => Navigator.of(context).pushReplacement(
                  MaterialPageRoute<void>(
                    builder: (_) => const AuthPage(mode: AuthMode.login),
                  ),
                ),
            child: const Text('Ir a iniciar sesión'),
          ),
        ],
      ],
    ),
  );
}

class PrivacyPage extends StatelessWidget {
  const PrivacyPage({super.key});
  @override
  Widget build(BuildContext context) => AgroPage(
    title: 'Tu información',
    child: ListView(
      padding: fieldPagePadding,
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
