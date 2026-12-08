import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:agrocic_mobile/core/app_state.dart';
import 'package:agrocic_mobile/core/theme.dart';
import 'package:agrocic_mobile/main.dart';

class ThemeTestState extends AppState {
  ThemeTestState(super.client, super.prefs) {
    loading = false;
  }

  @override
  bool get signedIn => true;

  @override
  String get userId => 'theme-test';
}

double contrast(Color a, Color b) {
  final first = a.computeLuminance();
  final second = b.computeLuminance();
  return first >= second
      ? (first + .05) / (second + .05)
      : (second + .05) / (first + .05);
}

void main() {
  test('light surfaces and green actions use readable foreground colors', () {
    final theme = agroTheme();
    const colors = AgroColors.light;
    expect(theme.brightness, Brightness.light);
    expect(theme.scaffoldBackgroundColor, Colors.white);
    expect(theme.colorScheme.surface, Colors.white);
    expect(colors.text.computeLuminance(), lessThan(.05));
    expect(theme.colorScheme.surfaceTint, Colors.transparent);
    expect(theme.colorScheme.primary, colors.action);
    expect(theme.colorScheme.onPrimary, colors.onAction);
    expect(contrast(colors.onAction, colors.action), greaterThan(4.5));
    expect(
      theme.filledButtonTheme.style!.backgroundColor!.resolve({}),
      colors.action,
    );
  });

  test('dark surfaces, overlays and green actions maintain contrast', () {
    final theme = agroTheme(brightness: Brightness.dark);
    const colors = AgroColors.dark;
    expect(theme.scaffoldBackgroundColor, Colors.black);
    expect(theme.colorScheme.surface, Colors.black);
    expect(theme.extension<AgroColors>(), colors);
    expect(theme.dialogTheme.backgroundColor, colors.surface);
    expect(theme.bottomSheetTheme.backgroundColor, colors.surface);
    expect(theme.navigationBarTheme.backgroundColor, colors.surface);
    expect(theme.inputDecorationTheme.fillColor, colors.surface);
    expect(theme.snackBarTheme.backgroundColor, colors.elevated);
    expect(theme.snackBarTheme.behavior, SnackBarBehavior.floating);
    expect(theme.popupMenuTheme.color, colors.elevated);
    expect(contrast(colors.onAction, colors.action), greaterThan(4.5));
    for (final background in [
      colors.background,
      colors.surface,
      colors.elevated,
      colors.fieldHighlight,
      colors.softGreen,
      colors.bannerStart,
    ]) {
      expect(contrast(colors.text, background), greaterThan(4.5));
      expect(contrast(colors.muted, background), greaterThan(4.5));
    }
  });

  testWidgets('Profile changes the app theme and remembers it on restart', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final client =
        (await tester.runAsync(
          () async => SupabaseClient(
            'http://localhost:54321',
            'test-key',
            authOptions: const AuthClientOptions(autoRefreshToken: false),
          ),
        ))!;
    Widget app(ThemeTestState state) => ChangeNotifierProvider<AppState>.value(
      value: state,
      child: const AgroApp(configured: true),
    );
    final first = ThemeTestState(client, prefs);
    await tester.pumpWidget(app(first));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Perfil'));
    await tester.pumpAndSettle();
    final settings = find.text('Configuración').hitTestable();
    await tester.scrollUntilVisible(settings, 200);
    await tester.tap(settings);
    await tester.pumpAndSettle();

    final switchTile = find.widgetWithText(SwitchListTile, 'Modo oscuro');
    expect(tester.widget<SwitchListTile>(switchTile).value, isFalse);
    await tester.tap(switchTile);
    await tester.pumpAndSettle();
    expect(tester.widget<SwitchListTile>(switchTile).value, isTrue);
    expect(Theme.of(tester.element(switchTile)).brightness, Brightness.dark);
    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    expect(
      Theme.of(tester.element(find.byType(NavigationBar))).brightness,
      Brightness.dark,
    );

    await tester.pumpWidget(const SizedBox.shrink());
    first.dispose();
    final restarted = ThemeTestState(client, prefs);
    await tester.pumpWidget(app(restarted));
    await tester.pumpAndSettle();
    expect(
      Theme.of(tester.element(find.byType(NavigationBar))).brightness,
      Brightness.dark,
    );
    await restarted.setDarkMode(false);
    await tester.pumpAndSettle();
    expect(
      Theme.of(tester.element(find.byType(NavigationBar))).brightness,
      Brightness.light,
    );
    await tester.pumpWidget(const SizedBox.shrink());
    restarted.dispose();
    await tester.runAsync(client.dispose);
  });
}
