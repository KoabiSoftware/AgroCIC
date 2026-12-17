import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'core/app_state.dart';
import 'core/config.dart';
import 'core/platform_status.dart';
import 'core/theme.dart';
import 'core/task_reminders.dart';
import 'screens/auth.dart';
import 'screens/home.dart';
import 'widgets/ui.dart';
import 'widgets/platform_notice.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  if (!AppConfig.isConfigured) {
    runApp(const AgroApp());
    return;
  }
  try {
    await Supabase.initialize(
      url: AppConfig.supabaseUrl,
      publishableKey: AppConfig.supabaseKey,
    );
    final prefs = await SharedPreferences.getInstance();
    await TaskReminders.instance.initialize();
    final state = AppState(Supabase.instance.client, prefs);
    runApp(
      MultiProvider(
        providers: [
          ChangeNotifierProvider.value(value: state),
          ChangeNotifierProvider(
            create: (_) => PlatformStatus(Supabase.instance.client)..start(),
          ),
        ],
        child: const AgroApp(configured: true),
      ),
    );
    await state.initialize();
  } catch (error) {
    runApp(AgroApp(startupError: error.toString()));
  }
}

class AgroApp extends StatelessWidget {
  const AgroApp({super.key, this.configured = false, this.startupError});
  static final _day = agroTheme(),
      _night = agroTheme(brightness: Brightness.dark);
  final bool configured;
  final String? startupError;
  @override
  Widget build(BuildContext context) {
    final state = configured ? context.watch<AppState>() : null;
    final platform = configured ? context.watch<PlatformStatus?>() : null;
    return MaterialApp(
      key: ValueKey(configured ? state?.userId : 'configuration'),
      title: 'AgroCIC',
      debugShowCheckedModeBanner: false,
      theme: _day,
      darkTheme: _night,
      themeAnimationDuration: Duration.zero,
      themeMode: state?.darkMode == true ? ThemeMode.dark : ThemeMode.light,
      builder:
          (context, child) => AnnotatedRegion<SystemUiOverlayStyle>(
            value: agroSystemOverlayStyle(
              Theme.of(context).brightness,
              context.agroColors.background,
            ),
            child: Stack(
              fit: StackFit.expand,
              children: [
                Offstage(
                  offstage:
                      platform?.maintenance == true &&
                      state?.profile['role'] != 'admin',
                  child: child ?? const SizedBox.shrink(),
                ),
                if (platform?.maintenance == true &&
                    state?.profile['role'] != 'admin')
                  MaintenanceNotice(message: platform!.maintenanceMessage)
                else if (platform?.hasUpdate == true && state?.signedIn == true)
                  AppUpdateNotice(status: platform!)
                else if (state?.signedIn == true &&
                    state?.premiumNotice != null)
                  PremiumAccessNotice(state: state!),
              ],
            ),
          ),
      locale: const Locale('es'),
      supportedLocales: const [Locale('es'), Locale('en')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      home:
          configured
              ? const AuthGate()
              : ConfigurationPage(error: startupError),
    );
  }
}

class AuthGate extends StatelessWidget {
  const AuthGate({super.key});
  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    if (state.recoveringPassword) return const AuthPage(mode: AuthMode.reset);
    if (state.loading) {
      return const Scaffold(body: AgroLoading());
    }
    if (!state.signedIn) return const WelcomePage();
    return const AppShell();
  }
}

class ConfigurationPage extends StatelessWidget {
  const ConfigurationPage({super.key, this.error});
  final String? error;
  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(28),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 520),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Brand(),
                const SizedBox(height: 40),
                Text(
                  'Conecta tu AgroCIC',
                  style: Theme.of(context).textTheme.headlineLarge,
                ),
                gap,
                const Text(
                  'La aplicación está instalada. Para comenzar, configura tu proyecto Supabase y la dirección de la API.',
                ),
                const SizedBox(height: 24),
                const Surface(
                  child: SelectableText(
                    '1. Copia config/local.example.json a config/local.json.\n\n2. Añade SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY y API_BASE_URL.\n\n3. Ejecuta:\nflutter run --dart-define-from-file=config/local.json',
                  ),
                ),
                gap,
                if (error != null) ErrorPanel('No se pudo iniciar: $error'),
                Text(
                  'La clave de servicio de Supabase sólo pertenece al backend. Nunca la incluyas en la app.',
                  style: TextStyle(color: context.agroColors.muted),
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}
