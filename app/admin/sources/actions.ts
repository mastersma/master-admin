"use server";

import { requireAdmin } from "@/lib/auth";

export async function saveSource(d: Record<string, string>): Promise<{ error?: string }> {
  const supabase = await requireAdmin();
  const name = (d.name ?? "").trim();
  if (!name) return { error: "Source ka naam likhiye." };
  const row = {
    name,
    whatsapp_name: d.whatsapp_name?.trim() || null,
    whatsapp_number: d.whatsapp_number?.trim() || null,
    notes: d.notes?.trim() || null,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = d.id
    ? await supabase.from("product_sources").update(row).eq("id", d.id).select("id")
    : await supabase.from("product_sources").insert(row).select("id");
  if (error) return { error: `Save nahi hua: ${error.message}` };
  if (!data.length) return { error: "Save nahi hua." };
  return {};
}

export async function deleteSource(id: string): Promise<{ error?: string }> {
  const supabase = await requireAdmin();
  const { data, error } = await supabase.from("product_sources").delete().eq("id", id).select("id");
  if (error) return { error: `Delete nahi hua: ${error.message}` };
  if (!data.length) return { error: "Delete nahi hua." };
  return {};
}
