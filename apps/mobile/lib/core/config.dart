class AppConfig {
  static const supabaseUrl = String.fromEnvironment('SUPABASE_URL');
  static const supabaseKey = String.fromEnvironment('SUPABASE_PUBLISHABLE_KEY');
  static const apiUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://localhost:4000/v1',
  );
  static const authRedirect = String.fromEnvironment(
    'AUTH_REDIRECT_URL',
    defaultValue: 'io.agrocic.app://login-callback/',
  );
  static bool get isConfigured =>
      (supabaseUrl.startsWith('https://') ||
          supabaseUrl.startsWith('http://127.0.0.1:') ||
          supabaseUrl.startsWith('http://localhost:') ||
          supabaseUrl.startsWith('http://10.0.2.2:')) &&
      !supabaseUrl.contains('your-project') &&
      supabaseKey.length > 20 &&
      !supabaseKey.startsWith('your-');
}
