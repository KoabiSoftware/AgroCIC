import { supabase } from "./supabase";
import type { SessionScope } from "./session-scope";
import { createScopedRequester } from "./scoped-request";

export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/v1"
).replace(/\/$/, "");

export function createApiClient(scope: SessionScope) {
  const api = createScopedRequester(
    scope,
    () => supabase().auth.getSession(),
    API_URL,
  );
  const authRequest = createScopedRequester(
    scope,
    () => supabase().auth.getSession(),
    (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "") +
      "/auth/v1",
  );
  const changePassword = (password: string) =>
    authRequest("/user", {
      method: "PUT",
      headers: {
        apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "",
      },
      body: JSON.stringify({ password }),
    });
  const post = <T = any>(path: string, data: unknown = {}) =>
    api<T>(path, { method: "POST", body: JSON.stringify(data) });
  const patch = <T = any>(path: string, data: unknown) =>
    api<T>(path, { method: "PATCH", body: JSON.stringify(data) });
  async function upload(file: File, cropId?: string) {
    const data = new FormData();
    data.set("file", file);
    if (cropId) data.set("crop_id", cropId);
    return api<{ path: string; signed_url: string }>("/uploads", {
      method: "POST",
      body: data,
    });
  }
  async function exportCsv(cropId: string) {
    const blob = await api<Blob>(`/crops/${cropId}/export`);
    const link = document.createElement("a"),
      url = URL.createObjectURL(blob);
    link.href = url;
    link.download = `agrocic-${cropId}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return { api, post, patch, upload, exportCsv, changePassword };
}
export type ApiClient = ReturnType<typeof createApiClient>;
