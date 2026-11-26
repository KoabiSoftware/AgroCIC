import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:agrocic_mobile/core/app_state.dart';
import 'package:agrocic_mobile/core/theme.dart';
import 'package:agrocic_mobile/screens/auth.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  for (final width in [320.0, 390.0, 600.0]) {
    testWidgets(
      'welcome and authentication layouts fit ${width.toInt()}px and enlarged text',
      (tester) async {
        tester.view.physicalSize = Size(width, 844);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        SharedPreferences.setMockInitialValues({});
        final client =
            (await tester.runAsync(
              () async => SupabaseClient(
                'http://localhost:54321',
                'test-key',
                authOptions: const AuthClientOptions(autoRefreshToken: false),
              ),
            ))!;
        final state = AppState(client, await SharedPreferences.getInstance());
        for (final scale in [1.0, 1.4]) {
          for (final screen in <Widget>[
            const WelcomePage(),
            for (final mode in AuthMode.values) AuthPage(mode: mode),
          ]) {
            await tester.pumpWidget(
              ChangeNotifierProvider.value(
                value: state,
                child: MaterialApp(
                  theme: agroTheme(),
                  builder:
                      (context, child) => MediaQuery(
                        data: MediaQuery.of(
                          context,
                        ).copyWith(textScaler: TextScaler.linear(scale)),
                        child: child!,
                      ),
                  home: screen,
                ),
              ),
            );
            await tester.pumpAndSettle();
            expect(tester.takeException(), isNull);
            await tester.pumpWidget(const SizedBox.shrink());
          }
        }
        state.dispose();
        await tester.runAsync(() => client.dispose());
      },
    );
  }
}
