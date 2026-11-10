"use client";
import { useState, useEffect, FormEvent } from "react";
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
        <Link className="button button-lime" href="/">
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
    title: "Qué bueno tenerte aquí.",
    subtitle: "Ingresa a tu cuenta y continúa cuidando tus cultivos.",
    button: "Iniciar sesión",
  },
  registro: {
    title: "Tu campo empieza aquí.",
    subtitle:
      "Una cuenta para organizar todos tus cultivos y acompañar cada decisión.",
    button: "Crear mi cuenta",
  },
  recuperar: {
    title: "Recupera tu acceso.",
    subtitle: "Te enviaremos un enlace para establecer una nueva contraseña.",
    button: "Enviar enlace",
  },
  restablecer: {
    title: "Elige una nueva contraseña.",
    subtitle: "Usa una contraseña única de al menos 8 caracteres.",
    button: "Guardar contraseña",
  },
};

export function AuthForm({ mode }: { mode: string }) {
  const { scope } = useAuth();
  return <AuthFormSession key={scope.epoch} mode={mode} />;
}
function AuthFormSession({ mode }: { mode: string }) {
  const { changePassword } = useApi();
  const config = modes[mode] ?? modes.ingresar;
  const router = useRouter();
  const search = useSearchParams();
  const { session } = useAuth();
  const [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false),
    [showPassword, setShowPassword] = useState(false);
  const next = search.get("next");
  // Only the two internal workspaces are valid post-login destinations.
  const destination = next === "/panel" ? "/panel" : "/app";
  useEffect(() => {
    if (session && (mode === "ingresar" || mode === "registro"))
      router.replace(destination);
  }, [session, mode, destination, router]);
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
        const { data: result, error } = await sb.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: String(data.get("full_name") || "").trim() },
            emailRedirectTo: window.location.origin + "/auth/callback",
          },
        });
        if (error) throw error;
        if (result.session) router.replace("/app");
        else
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
        router.replace(destination);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-layout">
      <aside className="auth-photo">
        <img
          src="/images/hero-farm.webp"
          alt="Paisaje de cultivos entre montañas"
        />
        <Brand dark />
        <div>
          <div className="eyebrow">INTELIGENCIA QUE CRECE CONTIGO</div>
          <h1 style={{ marginTop: 20 }}>
            Cada cultivo.
            <br />
            <em>
              Una nueva
              <br />
              perspectiva.
            </em>
          </h1>
          <p>
            El conocimiento de tu campo, las labores de cada día y tus próximas
            decisiones. Todo en un mismo lugar.
          </p>
          <div className="auth-photo-footer">
            Café · Cacao · Maíz · Y todo lo que cultivas
          </div>
        </div>
      </aside>
      <section className="auth-main">
        <Link className="auth-back" href="/">
          <ArrowLeft size={16} />
          Volver al inicio
        </Link>
        <Brand />
        <div className="auth-box">
          <div className="kicker">
            <span />
            BIENVENIDO A AGROCIC
          </div>
          <h1>{config.title}</h1>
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
          <form className="form-stack" onSubmit={submit}>
            {mode === "registro" && (
              <label className="field">
                Nombre completo
                <input
                  name="full_name"
                  autoComplete="name"
                  placeholder="Tu nombre"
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
                  autoComplete="email"
                  placeholder="tu@correo.com"
                  required
                  maxLength={254}
                />
              </label>
            )}
            {mode !== "recuperar" && (
              <label className="field">
                Contraseña
                <div style={{ position: "relative" }}>
                  <input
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
                    style={{
                      width: "100%",
                      padding: "13px 43px 13px 14px",
                      border: "1px solid #d1dacb",
                      borderRadius: 9,
                      background: "white",
                      minHeight: 46,
                      fontSize: 14,
                      color: "var(--ink)",
                    }}
                  />
                  <button
                    type="button"
                    style={{
                      position: "absolute",
                      right: 8,
                      top: 10,
                      padding: 4,
                      color: "#6c7c60",
                    }}
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={
                      showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
                    }
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>
            )}
            {mode === "ingresar" && (
              <Link className="form-link" href="/auth/recuperar">
                Olvidé mi contraseña
              </Link>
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
          <p className="form-footer">
            {mode === "ingresar" ? (
              <>
                ¿Aún no tienes cuenta?{" "}
                <Link href="/auth/registro">Comenzar</Link>
              </>
            ) : (
              <>
                ¿Ya tienes cuenta?{" "}
                <Link href="/auth/ingresar">Iniciar sesión</Link>
              </>
            )}
          </p>
        </div>
      </section>
    </main>
  );
}
