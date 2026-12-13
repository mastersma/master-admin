import { createClient } from "@supabase/supabase-js";

// Sirf server me use hota hai. Service role key kabhi browser me nahi jati.
export function masterService() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Master ki Supabase env keys Vercel me nahi mili.");
  return createClient(url, key, { auth: { persistSession: false } });
}

// Store ka database. Env naam: <PREFIX>_SUPABASE_URL aur <PREFIX>_SERVICE_KEY
export function storeService(prefix: string) {
  const url = process.env[`${prefix}_SUPABASE_URL`];
  const key = process.env[`${prefix}_SERVICE_KEY`];
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}
