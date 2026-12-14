"use client";
import { useState, useEffect, useRef, FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
} from "lucide-react";
import { Brand } from "./brand";
import { configured, supabase } from "@/lib/supabase";
import { useAuth, useApi } from "./auth-provider";
import { AppearanceButton } from "./appearance";
import { landingImage, useLandingStatus } from "./platform-status";
import { authErrorMessage } from "@/lib/auth-errors";
import "./auth-form.css";

export function SetupNotice() {
  return (
    <div className="setup-page">
      <div className="setup-card">
        <Brand dark />
        <h1>Tu proyecto está listo para conectarse.</h1>
        <p>
          Configura tu proyecto Supabase y la dirección de la API para comenzar
          a usar tu cuenta. La landing ya está disponible.
        </p>
        <pre>
          {
            "apps/web/.env.local\n\nNEXT_PUBLIC_SUPABASE_URL=…\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=…\nNEXT_PUBLIC_API_URL=http://localhost:4000/v1"
          }
        </pre>
        <p>
          Encontrarás los pasos, las migraciones de la base de datos y la
          configuración de autenticación en el README del proyecto.
        </p>
        <Link className="button button-green" href="/">
          Volver a la landing <ArrowUpRight size={17} />
        </Link>
      </div>
    </div>
  );
}

const modes: Record<
  string,
  { title: string; subtitle: string; button: string }
> = {
  ingresar: {
    title: "Tu campo te espera",
    subtitle: "Inicia sesión y continúa donde lo dejaste.",
    button: "Iniciar sesión",
  },
  registro: {
    title: "Tu campo empieza aquí",
    subtitle:
      "Una cuenta para organizar todos tus cultivos y acompañar cada decisión.",
    button: "Crear mi cuenta",
  },
  recuperar: {
    title: "Recupera tu acceso",
    subtitle: "Te enviaremos un enlace para establecer una nueva contraseña.",
    button: "Enviar enlace",
  },
  restablecer: {
    title: "Elige una nueva contraseña",
    subtitle: "Usa una contraseña única de al menos 8 caracteres.",
    button: "Guardar contraseña",
  },
};

export function AuthForm({ mode }: { mode: string }) {
  const { scope } = useAuth();
  return <AuthFormSession key={`${scope.epoch}:${mode}`} mode={mode} />;
}
function AuthFormSession({ mode: initialMode }: { mode: string }) {
  const {settings}=useLandingStatus();
  const [mode, setMode] = useState(initialMode);
  const passwordInput = useRef<HTMLInputElement>(null);
  const isAccessMode = mode === "ingresar" || mode === "registro";
  const { changePassword } = useApi();
  const config = modes[mode] ?? modes.ingresar;
  const router = useRouter();
  const search = useSearchParams();
  const { session, profile, error: profileError } = useAuth();
  const [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false),
    [showPassword, setShowPassword] = useState(false);
  useEffect(() => {
    if (!isAccessMode || !configured) return;
    router.prefetch("/panel");
    router.prefetch("/app");
  }, [router, isAccessMode]);
  const next = search.get("next");
  const fieldNext = next && /^\/panel\?area=campo(?:&section=[a-z]+)?$/.test(next) ? next : null;
  const destination = fieldNext && profile && profile.role !== "farmer" ? fieldNext
    : profile?.role === "agronomist" ? "/panel"
    : next === "/cuenta" ? "/cuenta"
    : profile?.role === "admin" ? "/panel" : "/app";
  useEffect(() => {
    if (session && (profile || profileError) && (mode === "ingresar" || mode === "registro"))
      router.replace(destination);
  }, [session, profile, profileError, mode, destination, router]);
  function switchMode(nextMode: "ingresar" | "registro") {
    if (mode === nextMode) return;
    setError("");
    setSuccess("");
    setShowPassword(false);
    if (passwordInput.current) passwordInput.current.value = "";
    setMode(nextMode);
  }

  if (session && isAccessMode) return <div className="loading-page login-transition" role="status"><div><Brand dark linked={false}/><span className="login-progress"/><span>Abriendo tu espacio…</span></div></div>;
  if (!configured) return <SetupNotice />;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setBusy(true);
    const data = new FormData(event.currentTarget);
    try {
      const email = String(data.get("email") || "").trim();
      const password = String(data.get("password") || "");
      const sb = supabase();
      if (mode === "registro") {
        const fullName = String(data.get("full_name") || "").trim().replace(/\s+/g, " ");
        if (fullName.split(" ").length < 2) throw new Error("Escribe tu nombre y apellido.");
        const { data: result, error } = await sb.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName },
            emailRedirectTo: window.location.origin + "/auth/callback",
          },
        });
        if (error) throw error;
        if (!result.session)
          setSuccess(
            "Revisa tu correo y confirma tu cuenta para poder ingresar. Si ya tenías una cuenta, puedes iniciar sesión o recuperar tu acceso.",
          );
      } else if (mode === "recuperar") {
        const { error } = await sb.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + "/auth/restablecer",
        });
        if (error) throw error;
        setSuccess(
          "Si existe una cuenta con ese correo, recibirás un enlace para recuperar tu acceso.",
        );
      } else if (mode === "restablecer") {
        if (!session)
          throw new Error(
            "Abre el enlace de recuperación que enviamos a tu correo antes de cambiar la contraseña.",
          );
        await changePassword(password);
        setSuccess(
          "Tu contraseña se actualizó correctamente. Ya puedes volver a tu espacio.",
        );
      } else {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-layout auth-compact">
      <div className="auth-wrap">
        <header className="auth-topbar">
          <Brand />
          <div className="auth-topbar-actions"><AppearanceButton /><Link className="auth-back" href="/"><ArrowLeft size={14} />Volver al inicio</Link></div>
        </header>
        <div className="auth-shell">
      <aside className="auth-photo" aria-label="Tu primera parcela en AgroCIC">
        <img src={landingImage("auth",settings)} width={1120} height={1400} alt="" fetchPriority="high" />
        <div>
          <p className="auth-photo-title">El primer paso empieza en <strong>tu parcela</strong></p>
          <p>Registra un cultivo y comienza a construir su historia, una observación a la vez.</p>
        </div>
      </aside>
      <section className="auth-main" aria-labelledby="auth-title">
        <div className="auth-box">
          {isAccessMode && (
            <div className="auth-tabs" role="group" aria-label="Opciones de acceso">
              <button type="button" disabled={busy} aria-pressed={mode === "ingresar"} onClick={() => switchMode("ingresar")}>Iniciar sesión</button>
              <button type="button" disabled={busy} aria-pressed={mode === "registro"} onClick={() => switchMode("registro")}>Crear cuenta</button>
            </div>
          )}
          <div className="kicker">
            <span />
            BIENVENIDO A AGROCIC
          </div>
          <h1 id="auth-title">{config.title}</h1>
          <p>{config.subtitle}</p>
          {error && (
            <div className="alert alert-error" role="alert">
              <AlertCircle size={18} />
              {error}
            </div>
          )}
          {success && (
            <div className="alert alert-success" role="status">
              <CheckCircle2 size={18} />
              <span>
                {success}
                {mode === "restablecer" && (
                  <Link
                    href="/app"
                    style={{ display: "block", fontWeight: 700, marginTop: 10 }}
                  >
                    Ir a mis cultivos →
                  </Link>
                )}
              </span>
            </div>
          )}
          <form method="post" className="form-stack" onSubmit={submit} aria-busy={busy}>
            {mode === "registro" && (
              <label className="field">
                Nombre completo
                <input
                  name="full_name"
                  autoComplete="name"
                  placeholder="Tu nombre y apellido"
                  minLength={2}
                  maxLength={100}
                  required
                />
              </label>
            )}
            {mode !== "restablecer" && (
              <label className="field">
                Correo electrónico
                <input
                  type="email"
                  name="email"
                  autoComplete={mode === "ingresar" ? "username" : "email"}
                  placeholder="tu@correo.com"
                  required
                  maxLength={254}
                />
              </label>
            )}
            {mode !== "recuperar" && (
              <div className="field">
                <div className="auth-field-heading">
                  <label htmlFor="auth-password">Contraseña</label>
                  {mode === "ingresar" && <Link className="form-link" href="/auth/recuperar">¿La olvidaste?</Link>}
                </div>
                <div className="auth-password">
                  <input
                    id="auth-password"
                    ref={passwordInput}
                    type={showPassword ? "text" : "password"}
                    name="password"
                    autoComplete={
                      mode === "ingresar" ? "current-password" : "new-password"
                    }
                    placeholder={
                      mode === "ingresar"
                        ? "Tu contraseña"
                        : "Al menos 8 caracteres"
                    }
                    minLength={mode === "ingresar" ? 1 : 8}
                    maxLength={128}
                    required
                  />
                  <button
                    type="button"
                    className="auth-password-toggle"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={
                      showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
                    }
                    aria-pressed={showPassword}
                    aria-controls="auth-password"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
            )}
            {mode === "registro" && (
              <label className="form-checkbox">
                <input type="checkbox" required />
                <span>
                  Acepto los{" "}
                  <Link href="/terminos" target="_blank">
                    términos de uso
                  </Link>{" "}
                  y he leído la{" "}
                  <Link href="/privacidad" target="_blank">
                    política de privacidad
                  </Link>
                  .
                </span>
              </label>
            )}
            <button
              disabled={busy}
              className="button button-forest"
              type="submit"
            >
              {busy ? "Un momento…" : config.button}
              {!busy && <ArrowUpRight size={17} />}
            </button>
          </form>
          {!isAccessMode && (
            <p className="form-footer">
              <Link href="/auth/ingresar">Volver a iniciar sesión</Link>
            </p>
          )}
        </div>
      </section>
        </div>
      </div>
    </main>
  );
}
