import { createClient } from "@supabase/supabase-js";

// Sirf server me use hota hai. Service role key kabhi browser me nahi jati.
export function masterService() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Master ki Supabase env keys Vercel me nahi mili.");
  return createClient(url, key, { auth: { persistSession: false } });
}
