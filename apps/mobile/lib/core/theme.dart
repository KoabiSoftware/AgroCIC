import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

class AgroColors extends ThemeExtension<AgroColors> {
  const AgroColors({
    required this.background,
    required this.surface,
    required this.elevated,
    required this.border,
    required this.green,
    required this.action,
    required this.onAction,
    required this.orange,
    required this.text,
    required this.muted,
    required this.accent,
    required this.softGreen,
    required this.fieldHighlight,
    required this.softOrange,
    required this.error,
    required this.bannerStart,
  });

  final Color background;
  final Color surface;
  final Color elevated;
  final Color border;
  final Color green;
  final Color action;
  final Color onAction;
  final Color orange;
  final Color text;
  final Color muted;
  final Color accent;
  final Color softGreen;
  final Color fieldHighlight;
  final Color softOrange;
  final Color error;
  final Color bannerStart;

  static const light = AgroColors(
    background: Color(0xFFFFFFFF),
    surface: Color(0xFFFFFFFF),
    elevated: Color(0xFFF3F3F3),
    border: Color(0xFFD6D6D6),
    green: Color(0xFF009F08),
    action: Color(0xFF008307),
    onAction: Color(0xFFFFFFFF),
    orange: Color(0xFF9C410B),
    text: Color(0xFF161616),
    muted: Color(0xFF525252),
    accent: Color(0xFF007A07),
    softGreen: Color(0xFFE1F5E2),
    fieldHighlight: Color(0xFFF3F3F3),
    softOrange: Color(0xFFFFEDDE),
    error: Color(0xFFA12826),
    bannerStart: Color(0xFFFAFAFA),
  );

  static const dark = AgroColors(
    background: Color(0xFF000000),
    surface: Color(0xFF000000),
    elevated: Color(0xFF171717),
    border: Color(0xFF424242),
    green: Color(0xFF49C45B),
    action: Color(0xFF49C45B),
    onAction: Color(0xFF101D12),
    orange: Color(0xFFFFB589),
    text: Color(0xFFF4F4F4),
    muted: Color(0xFFB8B8B8),
    accent: Color(0xFF7DDA8C),
    softGreen: Color(0xFF1C3923),
    fieldHighlight: Color(0xFF171717),
    softOrange: Color(0xFF462C20),
    error: Color(0xFFFFAAA4),
    bannerStart: Color(0xFF111111),
  );

  @override
  AgroColors copyWith({
    Color? background,
    Color? surface,
    Color? elevated,
    Color? border,
    Color? green,
    Color? action,
    Color? onAction,
    Color? orange,
    Color? text,
    Color? muted,
    Color? accent,
    Color? softGreen,
    Color? fieldHighlight,
    Color? softOrange,
    Color? error,
    Color? bannerStart,
  }) => AgroColors(
    background: background ?? this.background,
    surface: surface ?? this.surface,
    elevated: elevated ?? this.elevated,
    border: border ?? this.border,
    green: green ?? this.green,
    action: action ?? this.action,
    onAction: onAction ?? this.onAction,
    orange: orange ?? this.orange,
    text: text ?? this.text,
    muted: muted ?? this.muted,
    accent: accent ?? this.accent,
    softGreen: softGreen ?? this.softGreen,
    fieldHighlight: fieldHighlight ?? this.fieldHighlight,
    softOrange: softOrange ?? this.softOrange,
    error: error ?? this.error,
    bannerStart: bannerStart ?? this.bannerStart,
  );

  @override
  AgroColors lerp(covariant AgroColors? other, double t) {
    if (other == null) return this;
    return AgroColors(
      background: Color.lerp(background, other.background, t)!,
      surface: Color.lerp(surface, other.surface, t)!,
      elevated: Color.lerp(elevated, other.elevated, t)!,
      border: Color.lerp(border, other.border, t)!,
      green: Color.lerp(green, other.green, t)!,
      action: Color.lerp(action, other.action, t)!,
      onAction: Color.lerp(onAction, other.onAction, t)!,
      orange: Color.lerp(orange, other.orange, t)!,
      text: Color.lerp(text, other.text, t)!,
      muted: Color.lerp(muted, other.muted, t)!,
      accent: Color.lerp(accent, other.accent, t)!,
      softGreen: Color.lerp(softGreen, other.softGreen, t)!,
      fieldHighlight: Color.lerp(fieldHighlight, other.fieldHighlight, t)!,
      softOrange: Color.lerp(softOrange, other.softOrange, t)!,
      error: Color.lerp(error, other.error, t)!,
      bannerStart: Color.lerp(bannerStart, other.bannerStart, t)!,
    );
  }
}

extension AgroThemeContext on BuildContext {
  AgroColors get agroColors =>
      Theme.of(this).extension<AgroColors>() ?? AgroColors.light;
}

SystemUiOverlayStyle agroSystemOverlayStyle(
  Brightness brightness,
  Color background,
) {
  final icons =
      brightness == Brightness.dark ? Brightness.light : Brightness.dark;
  return SystemUiOverlayStyle(
    statusBarColor: Colors.transparent,
    statusBarBrightness: brightness,
    statusBarIconBrightness: icons,
    systemNavigationBarColor: background,
    systemNavigationBarIconBrightness: icons,
  );
}

ThemeData agroTheme({Brightness brightness = Brightness.light}) {
  final isDark = brightness == Brightness.dark;
  final colors = isDark ? AgroColors.dark : AgroColors.light;
  final onOrange = isDark ? const Color(0xFF281408) : Colors.white;
  final scheme = ColorScheme.fromSeed(
    seedColor: colors.green,
    brightness: brightness,
  ).copyWith(
    primary: colors.action,
    onPrimary: colors.onAction,
    primaryContainer: colors.softGreen,
    onPrimaryContainer: colors.text,
    secondary: colors.orange,
    onSecondary: onOrange,
    secondaryContainer: colors.softGreen,
    onSecondaryContainer: colors.text,
    outline: colors.border,
    outlineVariant: colors.border,
    surface: colors.surface,
    surfaceDim: colors.background,
    surfaceBright: colors.surface,
    surfaceContainerLowest: colors.background,
    surfaceContainerLow: colors.surface,
    surfaceContainer: colors.surface,
    surfaceContainerHigh: colors.elevated,
    surfaceContainerHighest: colors.elevated,
    surfaceTint: Colors.transparent,
    onSurface: colors.text,
    onSurfaceVariant: colors.muted,
    error: colors.error,
    onError: isDark ? const Color(0xFF301211) : Colors.white,
  );

  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    scaffoldBackgroundColor: colors.background,
    colorScheme: scheme,
    canvasColor: colors.surface,
    extensions: [colors],
    cardTheme: CardThemeData(
      color: colors.surface,
      surfaceTintColor: Colors.transparent,
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: colors.surface,
      surfaceTintColor: Colors.transparent,
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: colors.surface,
      surfaceTintColor: Colors.transparent,
    ),
    popupMenuTheme: PopupMenuThemeData(
      color: colors.elevated,
      surfaceTintColor: Colors.transparent,
    ),
    tooltipTheme:
        isDark
            ? TooltipThemeData(
              decoration: BoxDecoration(
                color: colors.elevated,
                borderRadius: BorderRadius.circular(6),
              ),
              textStyle: TextStyle(color: colors.text),
            )
            : null,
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
    appBarTheme: AppBarTheme(
      backgroundColor: colors.background,
      foregroundColor: colors.text,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      centerTitle: false,
      toolbarHeight: 56,
      systemOverlayStyle: agroSystemOverlayStyle(brightness, colors.background),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: colors.surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 17),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: colors.border),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: colors.border),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: colors.accent, width: 1.6),
      ),
      labelStyle: TextStyle(color: colors.muted),
      prefixIconColor: colors.accent,
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: colors.action,
        foregroundColor: colors.onAction,
        minimumSize: const Size(double.infinity, 54),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15)),
        textStyle: const TextStyle(
          fontFamily: "Roboto",
          fontSize: 16,
          fontWeight: FontWeight.w700,
        ),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(double.infinity, 52),
        foregroundColor: colors.accent,
        side: BorderSide(color: colors.border),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15)),
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: colors.surface,
      indicatorColor: colors.softGreen,
      height: 68,
      labelTextStyle: WidgetStateProperty.resolveWith(
        (states) => TextStyle(
          color:
              states.contains(WidgetState.selected)
                  ? colors.text
                  : colors.muted,
          fontSize: 12,
          fontWeight: FontWeight.w600,
        ),
      ),
      iconTheme: WidgetStateProperty.resolveWith(
        (states) => IconThemeData(
          color:
              states.contains(WidgetState.selected)
                  ? colors.text
                  : colors.muted,
        ),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(foregroundColor: colors.accent),
    ),
    dividerTheme: DividerThemeData(color: colors.border, space: 28),
    snackBarTheme: SnackBarThemeData(
      backgroundColor: colors.elevated,
      contentTextStyle: TextStyle(color: colors.text),
      behavior: SnackBarBehavior.floating,
    ),
  );
}
