"use server";

import { requireAdmin } from "@/lib/auth";

export async function saveVendor(d: Record<string, string>): Promise<{ error?: string }> {
  const supabase = await requireAdmin();
  const business_name = (d.business_name ?? "").trim();
  if (!business_name) return { error: "Vendor ka naam likhiye." };
  const row = {
    business_name,
    owner_name: d.owner_name?.trim() || null,
    phone: d.phone?.trim() || null,
    notes: d.notes?.trim() || null,
  };
  const { data, error } = d.id
    ? await supabase.from("vendors").update(row).eq("id", d.id).select("id")
    : await supabase.from("vendors").insert(row).select("id");
  if (error) return { error: `Save nahi hua: ${error.message}` };
  if (!data.length) return { error: "Save nahi hua." };
  return {};
}

export async function deleteVendor(id: string): Promise<{ error?: string }> {
  const supabase = await requireAdmin();
  const { data, error } = await supabase.from("vendors").delete().eq("id", id).select("id");
  if (error) return { error: `Delete nahi hua: ${error.message}` };
  if (!data.length) return { error: "Delete nahi hua." };
  return {};
}
