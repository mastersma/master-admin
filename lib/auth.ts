import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Login + admin check. Har admin page aur server action isse use kare.
export async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) redirect("/admin"); // /admin "Access denied" dikhata hai

  return supabase;
}
