import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
import { Loading } from "@/components/workspace-ui";
export default async function AuthPage({
  params,
}: {
  params: Promise<{ mode: string }>;
}) {
  const { mode } = await params;
  return (
    <Suspense fallback={<div className="loading-page"><Loading page /></div>}>
      <AuthForm mode={mode} />
    </Suspense>
  );
}
