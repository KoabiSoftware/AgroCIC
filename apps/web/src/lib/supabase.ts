import { createClient, SupabaseClient } from "@supabase/supabase-js";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
export const configured =
  /^https?:\/\//.test(url) &&
  !!key &&
  !/YOUR_|your-project|placeholder/i.test(url + key);
let client: SupabaseClient | null = null;
export function supabase() {
  if (!configured)
    throw new Error(
      "Configura las variables de Supabase en apps/web/.env.local.",
    );
  if (!client)
    client = createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  return client;
}
