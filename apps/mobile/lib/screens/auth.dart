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
    body: SafeArea(
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 600),
          child: ListView(
            padding: const EdgeInsets.all(24),
            children: [
              const Brand(),
              const SizedBox(height: 28),
              ClipRRect(
                borderRadius: BorderRadius.circular(26),
                child: Image.asset(
                  'assets/images/farmer.webp',
                  height: 300,
                  fit: BoxFit.cover,
                  alignment: Alignment.center,
                ),
              ),
              const SizedBox(height: 30),
              const Text(
                'TU CULTIVO, CONECTADO',
                style: TextStyle(
                  color: AgroColors.lime,
                  letterSpacing: 2,
                  fontSize: 11,
                  fontWeight: FontWeight.w700,
                ),
              ),
              smallGap,
              Text(
                'Tu campo,\nen tus manos.',
                style: Theme.of(
                  context,
                ).textTheme.headlineLarge?.copyWith(fontSize: 42),
              ),
              gap,
              const Text(
                'Organiza tus parcelas, registra lo que ocurre y acompaña cada cultivo desde una sola cuenta.',
                style: TextStyle(color: AgroColors.muted, fontSize: 17),
              ),
              gap,
              const Wrap(
                spacing: 8,
                children: [
                  StatusPill('Cacao'),
                  StatusPill('Café'),
                  StatusPill('Maíz'),
                  StatusPill('Y más'),
                ],
              ),
              const SizedBox(height: 28),
              PrimaryButton(
                'Crear mi cuenta',
                orange: true,
                icon: Icons.arrow_forward,
                onPressed:
                    () => pushPage(
                      context,
                      const AuthPage(mode: AuthMode.register),
                    ),
              ),
              gap,
              OutlinedButton(
                onPressed:
                    () =>
                        pushPage(context, const AuthPage(mode: AuthMode.login)),
                child: const Text('Ya tengo una cuenta'),
              ),
              const SizedBox(height: 20),
              const Text(
                'Un espacio propio para cada cultivo.',
                textAlign: TextAlign.center,
                style: TextStyle(color: AgroColors.muted),
              ),
            ],
          ),
        ),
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
    AuthMode.login => 'Qué bueno verte de nuevo',
    AuthMode.register => 'Comienza con tu cuenta',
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
  void dispose() {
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
    final redirect = kIsWeb ? '${Uri.base.origin}/' : AppConfig.authRedirect;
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
                      'Revisa tu correo y abre el enlace de confirmación. Después podrás iniciar sesión.',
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
  Widget build(BuildContext context) => AgroPage(
    title: title,
    subtitle:
        widget.mode == AuthMode.forgot
            ? 'Te enviaremos un enlace para volver a tu cuenta.'
            : 'Tus cultivos y su historia, en un solo lugar.',
    child: Form(
      key: form,
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          if (widget.mode == AuthMode.register)
            formField('Nombre completo', name, required: true),
          if (widget.mode != AuthMode.reset)
            formField(
              'Correo electrónico',
              email,
              required: true,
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
                suffixIcon: IconButton(
                  tooltip:
                      obscure ? 'Mostrar contraseña' : 'Ocultar contraseña',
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
                      (value?.length ?? 0) < 8
                          ? 'Usa al menos 8 caracteres.'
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
              onChanged: (value) => setState(() => accepted = value ?? false),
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
              color: AgroColors.lime.withValues(alpha: .1),
              child: Text(success!),
            ),
            gap,
          ],
          PrimaryButton(
            action,
            busy: busy,
            orange: widget.mode == AuthMode.register,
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
          if (success != null && widget.mode == AuthMode.register)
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
      children: const [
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
          style: TextStyle(color: AgroColors.muted),
        ),
      ],
    ),
  );
}
