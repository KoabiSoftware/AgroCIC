import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
export default async function AuthPage({
  params,
}: {
  params: Promise<{ mode: string }>;
}) {
  const { mode } = await params;
  return (
    <Suspense fallback={<div className="loading-page">Cargando…</div>}>
      <AuthForm mode={mode} />
    </Suspense>
  );
}
