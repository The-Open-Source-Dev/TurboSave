import 'package:flutter/material.dart';

class AppTheme {
  // Light palette.
  static const Color lightBgCanvas = Color(0xFFF5F7F0);
  static const Color lightBgSurface = Color(0xFFFFFFFF); // Pure White
  static const Color lightBgElevated = Color(0xFFEDF1E5);
  static const Color lightBgHover = Color(0xFFE7ECDF);
  static const Color lightBorder = Color(0xFFD2D9C9);
  static const Color lightBorderSubtle = Color(0xFFE8ECE3);
  static const Color lightTextPrimary = Color(0xFF181F13);
  static const Color lightTextSecondary = Color(0xFF414C39);
  static const Color lightTextMuted = Color(0xFF526047);

  // Black canvas with neutral charcoal surfaces.
  static const Color darkBgCanvas = Color(0xFF000000);
  static const Color darkBgSurface = Color(0xFF141414);
  static const Color darkBgElevated = Color(0xFF212121);
  static const Color darkBgHover = Color(0xFF2C2C2C);
  static const Color darkBorder = Color(0xFF505050);
  static const Color darkBorderSubtle = Color(0xFF303030);
  static const Color darkTextPrimary = Color(0xFFF8F8F8);
  static const Color darkTextSecondary = Color(0xFFE0E0E0);
  static const Color darkTextMuted = Color(0xFFBDBDBD);

  static const Color brandLime = Color(0xFFB7F34A);
  // The darker green keeps text and focus outlines legible on white.
  static const Color lightGreenInk = Color(0xFF3A5C12);

  static const Color accentEmerald = Color(0xFF059669);
  static const Color accentAmber = Color(0xFFD97706);
  static const Color accentRose = Color(0xFFE11D48);

  // Platform Brand Colors
  static const Color tiktokColor = Color(0xFF00F2FE);
  static const Color facebookBlue = Color(0xFF1877F2);
  static const Color twitterBlue = Color(0xFF1DA1F2);
  static const Color soundcloudOrange = Color(0xFFFF5500);

  // Legacy static aliases for backward compatibility
  static const Color bgCanvas = darkBgCanvas;
  static const Color bgSurface = darkBgSurface;
  static const Color bgSurfaceElevated = darkBgElevated;
  static const Color bgPrimary = darkBgCanvas;
  static const Color bgSecondary = darkBgSurface;
  static const Color bgElevated = darkBgElevated;
  static const Color textPrimary = darkTextPrimary;
  static const Color textSecondary = darkTextSecondary;
  static const Color textMuted = darkTextMuted;
  static const Color borderHairline = Color(0x1FFFFFFF);
  static const Color borderSubtle = darkBorder;
  static const Color borderFocus = lightGreenInk;

  // Context-aware dynamic helpers
  static bool isDark(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark;

  static Color canvas(BuildContext context) =>
      isDark(context) ? darkBgCanvas : lightBgCanvas;

  static Color surface(BuildContext context) =>
      isDark(context) ? darkBgSurface : lightBgSurface;

  static Color surfaceElevated(BuildContext context) =>
      isDark(context) ? darkBgElevated : lightBgElevated;

  static Color border(BuildContext context) =>
      isDark(context) ? darkBorder : lightBorder;

  static Color borderLight(BuildContext context) =>
      isDark(context) ? darkBorderSubtle : lightBorderSubtle;

  static Color text(BuildContext context) =>
      isDark(context) ? darkTextPrimary : lightTextPrimary;

  static Color textSec(BuildContext context) =>
      isDark(context) ? darkTextSecondary : lightTextSecondary;

  static Color textMut(BuildContext context) =>
      isDark(context) ? darkTextMuted : lightTextMuted;

  static Color primary(BuildContext context) =>
      Theme.of(context).colorScheme.primary;

  // LIGHT THEME SPECIFICATION
  static ThemeData get lightTheme {
    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.light,
      scaffoldBackgroundColor: lightBgCanvas,
      primaryColor: brandLime,
      canvasColor: lightBgCanvas,
      cardColor: lightBgSurface,
      dividerColor: lightBorder,
      colorScheme: const ColorScheme.light(
        primary: lightGreenInk,
        onPrimary: Colors.white,
        secondary: lightGreenInk,
        primaryContainer: brandLime,
        onPrimaryContainer: lightTextPrimary,
        secondaryContainer: brandLime,
        onSecondaryContainer: lightTextPrimary,
        tertiary: lightGreenInk,
        onTertiary: Colors.white,
        tertiaryContainer: brandLime,
        onTertiaryContainer: lightTextPrimary,
        onSurfaceVariant: lightTextSecondary,
        inversePrimary: brandLime,
        onSecondary: Colors.white,
        surface: lightBgSurface,
        onSurface: lightTextPrimary,
        surfaceContainerHighest: lightBgElevated,
        error: accentRose,
        onError: Colors.white,
        outline: lightBorder,
      ),
      fontFamily: 'Manrope',
      textTheme: _textTheme(lightTextPrimary, lightTextSecondary),
      appBarTheme: const AppBarTheme(
        backgroundColor: lightBgSurface,
        foregroundColor: lightTextPrimary,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        titleTextStyle: TextStyle(
          color: lightTextPrimary,
          fontSize: 16,
          fontWeight: FontWeight.w700,
          letterSpacing: -0.2,
        ),
      ),
      dividerTheme: const DividerThemeData(
        color: lightBorder,
        thickness: 1,
        space: 1,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: lightBgElevated,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 16,
          vertical: 14,
        ),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: lightBorder),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: lightBorder),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: lightGreenInk, width: 1.8),
        ),
        hintStyle: const TextStyle(color: lightTextMuted, fontSize: 13),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: _filledButtonTheme.style!.merge(
          FilledButton.styleFrom(
            backgroundColor: brandLime,
            foregroundColor: lightTextPrimary,
          ),
        ),
      ),
      snackBarTheme: _snackBarTheme(lightBgSurface, lightTextPrimary),
      pageTransitionsTheme: _pageTransitions,
    );
  }

  // DARK THEME SPECIFICATION
  static ThemeData get darkTheme {
    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      scaffoldBackgroundColor: darkBgCanvas,
      primaryColor: darkTextPrimary,
      canvasColor: darkBgCanvas,
      cardColor: darkBgSurface,
      dividerColor: darkBorder,
      colorScheme: const ColorScheme.dark(
        primary: darkTextPrimary,
        onPrimary: darkBgCanvas,
        secondary: darkTextPrimary,
        onSecondary: darkBgCanvas,
        primaryContainer: darkBgHover,
        onPrimaryContainer: darkTextPrimary,
        secondaryContainer: darkBgHover,
        onSecondaryContainer: darkTextPrimary,
        tertiary: darkTextPrimary,
        onTertiary: darkBgCanvas,
        tertiaryContainer: darkBgHover,
        onTertiaryContainer: darkTextPrimary,
        onSurfaceVariant: darkTextSecondary,
        inversePrimary: Color(0xFF595959),
        surface: darkBgSurface,
        surfaceTint: Colors.transparent,
        onSurface: darkTextPrimary,
        surfaceContainerHighest: darkBgElevated,
        error: Color(0xFFFFB4AB),
        onError: Color(0xFF601410),
        outline: darkBorder,
      ),
      fontFamily: 'Manrope',
      textTheme: _textTheme(darkTextPrimary, darkTextSecondary),
      appBarTheme: const AppBarTheme(
        backgroundColor: darkBgSurface,
        foregroundColor: darkTextPrimary,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        titleTextStyle: TextStyle(
          color: darkTextPrimary,
          fontSize: 16,
          fontWeight: FontWeight.w700,
          letterSpacing: -0.2,
        ),
      ),
      dividerTheme: const DividerThemeData(
        color: darkBorder,
        thickness: 1,
        space: 1,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: darkBgElevated,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 16,
          vertical: 14,
        ),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: darkBorder),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: darkBorder),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: darkTextSecondary, width: 1.8),
        ),
        hintStyle: const TextStyle(color: darkTextMuted, fontSize: 13),
      ),
      filledButtonTheme: _filledButtonTheme,
      snackBarTheme: _snackBarTheme(darkBgElevated, darkTextPrimary),
      pageTransitionsTheme: _pageTransitions,
    );
  }

  static ThemeData get proTheme => darkTheme;

  static TextTheme _textTheme(Color primary, Color secondary) => TextTheme(
    displaySmall: TextStyle(
      color: primary,
      fontSize: 48,
      fontWeight: FontWeight.w800,
      letterSpacing: -2.2,
    ),
    headlineMedium: TextStyle(
      color: primary,
      fontSize: 30,
      fontWeight: FontWeight.w800,
      letterSpacing: -1,
    ),
    headlineSmall: TextStyle(
      color: primary,
      fontSize: 24,
      fontWeight: FontWeight.w700,
      letterSpacing: -.6,
    ),
    titleLarge: TextStyle(
      color: primary,
      fontSize: 20,
      fontWeight: FontWeight.w700,
      letterSpacing: -.4,
    ),
    titleMedium: TextStyle(
      color: primary,
      fontSize: 16,
      fontWeight: FontWeight.w700,
      letterSpacing: -.2,
    ),
    bodyLarge: TextStyle(color: secondary, fontSize: 16, height: 1.45),
    bodyMedium: TextStyle(color: secondary, fontSize: 14, height: 1.45),
    labelLarge: const TextStyle(
      fontSize: 14,
      fontWeight: FontWeight.w700,
      letterSpacing: -.1,
    ),
  ).apply(fontFamily: 'Manrope');

  static final FilledButtonThemeData _filledButtonTheme = FilledButtonThemeData(
    style: FilledButton.styleFrom(
      minimumSize: const Size(0, 50),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15)),
      textStyle: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
    ),
  );

  static SnackBarThemeData _snackBarTheme(Color background, Color foreground) =>
      SnackBarThemeData(
        backgroundColor: background,
        contentTextStyle: TextStyle(
          color: foreground,
          fontWeight: FontWeight.w600,
        ),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        insetPadding: const EdgeInsets.all(16),
      );

  static const PageTransitionsTheme _pageTransitions = PageTransitionsTheme(
    builders: {
      TargetPlatform.android: FadeForwardsPageTransitionsBuilder(),
      TargetPlatform.iOS: FadeForwardsPageTransitionsBuilder(),
      TargetPlatform.macOS: FadeForwardsPageTransitionsBuilder(),
      TargetPlatform.windows: FadeForwardsPageTransitionsBuilder(),
      TargetPlatform.linux: FadeForwardsPageTransitionsBuilder(),
    },
  );
}
