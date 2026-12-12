"use server";

import { requireAdmin } from "@/lib/auth";
import { slugify } from "@/lib/product-types";

export async function saveCategory(input: {
  id?: string;
  name: string;
  slug: string;
  description: string;
}): Promise<{ error?: string }> {
  const supabase = await requireAdmin();
  const name = input.name.trim();
  const slug = slugify(input.slug || name);
  if (!name) return { error: "Category ka naam likhiye." };
  if (!slug) return { error: "Slug English letters ya numbers me likhiye." };

  const row = { name, slug, description: input.description.trim() || null };
  const { data, error } = input.id
    ? await supabase.from("categories").update(row).eq("id", input.id).select("id")
    : await supabase.from("categories").insert(row).select("id");

  if (error) {
    return { error: error.code === "23505" ? "Ye slug pehle se hai." : `Save nahi hui: ${error.message}` };
  }
  if (!data.length) return { error: "Save nahi hui." };
  return {};
}

export async function deleteCategory(id: string): Promise<{ error?: string }> {
  const supabase = await requireAdmin();
  const { count, error: countError } = await supabase
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("category_id", id);

  if (countError) return { error: `Check nahi hua: ${countError.message}` };
  if (count) return { error: `Isme ${count} product hain, delete nahi hogi.` };

  const { data, error } = await supabase.from("categories").delete().eq("id", id).select("id");
  if (error) return { error: `Delete nahi hui: ${error.message}` };
  if (!data.length) return { error: "Delete nahi hui." };
  return {};
}
