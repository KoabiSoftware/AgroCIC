import 'package:flutter/material.dart';

class AgroColors {
  static const background = Color(0xFF101410);
  static const surface = Color(0xFF1A201B);
  static const elevated = Color(0xFF222A22);
  static const border = Color(0xFF35402E);
  static const lime = Color(0xFFB7F34B);
  static const orange = Color(0xFFF07926);
  static const text = Color(0xFFF3F6EF);
  static const muted = Color(0xFFAAB3A6);
  static const error = Color(0xFFFFA49E);
}

ThemeData agroTheme() => ThemeData(
  useMaterial3: true,
  brightness: Brightness.dark,
  scaffoldBackgroundColor: AgroColors.background,
  colorScheme: const ColorScheme.dark(
    primary: AgroColors.lime,
    onPrimary: AgroColors.background,
    secondary: AgroColors.orange,
    onSecondary: AgroColors.background,
    surface: AgroColors.surface,
    onSurface: AgroColors.text,
    error: AgroColors.error,
  ),
  fontFamily: 'Roboto',
  textTheme: const TextTheme(
    headlineLarge: TextStyle(
      fontSize: 34,
      fontWeight: FontWeight.w800,
      letterSpacing: -1.2,
    ),
    headlineMedium: TextStyle(
      fontSize: 27,
      fontWeight: FontWeight.w700,
      letterSpacing: -.7,
    ),
    titleLarge: TextStyle(
      fontSize: 21,
      fontWeight: FontWeight.w700,
      letterSpacing: -.3,
    ),
    titleMedium: TextStyle(fontSize: 17, fontWeight: FontWeight.w600),
    bodyLarge: TextStyle(fontSize: 16, height: 1.5),
    bodyMedium: TextStyle(fontSize: 14, height: 1.45),
    labelLarge: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
  ),
  appBarTheme: const AppBarTheme(
    backgroundColor: AgroColors.background,
    foregroundColor: AgroColors.text,
    surfaceTintColor: Colors.transparent,
    elevation: 0,
    centerTitle: false,
  ),
  inputDecorationTheme: InputDecorationTheme(
    filled: true,
    fillColor: AgroColors.surface,
    contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 17),
    border: OutlineInputBorder(
      borderRadius: BorderRadius.circular(14),
      borderSide: const BorderSide(color: AgroColors.border),
    ),
    enabledBorder: OutlineInputBorder(
      borderRadius: BorderRadius.circular(14),
      borderSide: const BorderSide(color: AgroColors.border),
    ),
    focusedBorder: OutlineInputBorder(
      borderRadius: BorderRadius.circular(14),
      borderSide: const BorderSide(color: AgroColors.lime, width: 1.6),
    ),
    labelStyle: const TextStyle(color: AgroColors.muted),
  ),
  filledButtonTheme: FilledButtonThemeData(
    style: FilledButton.styleFrom(
      minimumSize: const Size(double.infinity, 54),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15)),
      textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
    ),
  ),
  outlinedButtonTheme: OutlinedButtonThemeData(
    style: OutlinedButton.styleFrom(
      minimumSize: const Size(double.infinity, 52),
      foregroundColor: AgroColors.lime,
      side: const BorderSide(color: AgroColors.border),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15)),
    ),
  ),
  navigationBarTheme: NavigationBarThemeData(
    backgroundColor: AgroColors.surface,
    indicatorColor: AgroColors.lime,
    labelTextStyle: WidgetStateProperty.resolveWith(
      (states) => TextStyle(
        color:
            states.contains(WidgetState.selected)
                ? AgroColors.text
                : AgroColors.muted,
        fontSize: 12,
        fontWeight: FontWeight.w600,
      ),
    ),
    iconTheme: WidgetStateProperty.resolveWith(
      (states) => IconThemeData(
        color:
            states.contains(WidgetState.selected)
                ? AgroColors.background
                : AgroColors.muted,
      ),
    ),
  ),
  dividerTheme: const DividerThemeData(color: AgroColors.border, space: 28),
  snackBarTheme: const SnackBarThemeData(
    backgroundColor: AgroColors.elevated,
    contentTextStyle: TextStyle(color: AgroColors.text),
    behavior: SnackBarBehavior.floating,
  ),
);
