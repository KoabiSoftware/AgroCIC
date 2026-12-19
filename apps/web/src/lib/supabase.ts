import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { readDirectory } from "./account-directory";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
export const configured =
  /^https?:\/\//.test(url) &&
  !!key &&
  !/YOUR_|your-project|placeholder/i.test(url + key);
let client: SupabaseClient | null = null;
const defaultKey = configured ? `sb-${new URL(url).hostname.split(".")[0]}-auth-token` : "";
export const directoryKey = defaultKey + ".accounts";
export const sessionKey = (slot: string) => slot === "default" ? defaultKey : defaultKey + "." + slot;
export function accountDirectory() {
  try { return readDirectory(window.localStorage.getItem(directoryKey)); }
  catch { return readDirectory(null); }
}
// Pin the client for the lifetime of this document. A different identity gets a fresh app.
export const activeSlot = accountDirectory().slot;
export function accountClient(slot: string, active = false) {
  return createClient(url, key, {
    auth: {
      storageKey: sessionKey(slot),
      persistSession: true,
      autoRefreshToken: active,
      detectSessionInUrl: active,
    },
  });
}
export function supabase() {
  if (!configured)
    throw new Error(
      "Configura las variables de Supabase en apps/web/.env.local.",
    );
  if (!client) client = accountClient(activeSlot, true);
  return client;
}
