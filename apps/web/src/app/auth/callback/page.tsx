"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { configured, supabase } from "@/lib/supabase";
export default function Callback() {
  const router = useRouter();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!configured) {
      router.replace("/auth/ingresar");
      return;
    }
    supabase()
      .auth.getSession()
      .then(({ data, error }) => {
        if (error) setError(error.message);
        else if (data.session) router.replace("/app");
        else
          setError(
            "El enlace no es válido o ya expiró. Solicita uno nuevo o ingresa con tu contraseña.",
          );
      });
  }, [router]);
  return (
    <main className="loading-page">
      <div style={{ maxWidth: 420, padding: 25, textAlign: "center" }}>
        {error ? (
          <>
            <p style={{ lineHeight: 1.8, marginBottom: 20 }}>{error}</p>
            <Link className="button button-green" href="/auth/ingresar">
              Volver a ingresar
            </Link>
          </>
        ) : (
          <>
            <div className="spinner" />
            <p>Confirmando tu acceso…</p>
          </>
        )}
      </div>
    </main>
  );
}
