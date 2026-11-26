export function authErrorMessage(error: unknown): string {
  const value = error as { code?: string; message?: string; status?: number } | null;
  const code = value?.code;
  const message = value?.message || "";
  if (code === "invalid_credentials" || /invalid login credentials/i.test(message)) {
    return "El correo o la contraseña no son correctos.";
  }
  if (code === "email_not_confirmed" || /email not confirmed/i.test(message)) {
    return "Confirma tu correo antes de iniciar sesión. Revisa también la carpeta de spam.";
  }
  if (value?.status === 429 || /rate.limit|too many requests/i.test(message)) {
    return "Demasiados intentos. Espera un momento antes de volver a probar.";
  }
  if (code === "weak_password") return "Elige una contraseña más segura, de al menos 8 caracteres.";
  if (code === "signup_disabled") return "El registro está deshabilitado en este momento. Contacta al administrador.";
  if (/fetch|network|load failed/i.test(message)) return "No pudimos conectar con el servicio. Comprueba tu conexión e inténtalo de nuevo.";
  return message || "No pudimos completar la solicitud. Vuelve a intentarlo.";
}
