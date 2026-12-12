"use server";

import { refresh } from "next/cache";
import { requireAdmin } from "@/lib/auth";

export type ActionState = { error: string; ok: string };

export async function addCategory(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const supabase = await requireAdmin();
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  if (!slug) return { error: "Naam English letters ya numbers me likhiye.", ok: "" };

  const { error } = await supabase
    .from("categories")
    .insert({ name, slug, description: description || null });

  if (error) {
    return {
      error:
        error.code === "23505"
          ? "Is naam/slug ki category pehle se hai."
          : `Save nahi hui: ${error.message}`,
      ok: "",
    };
  }

  refresh();
  return { error: "", ok: `"${name}" add ho gayi.` };
}

export async function deleteCategory(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const supabase = await requireAdmin();
  const id = String(formData.get("id") ?? "");

  const { count, error: countError } = await supabase
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("category_id", id);

  if (countError) return { error: `Check nahi hua: ${countError.message}`, ok: "" };
  if (count) return { error: `Isme ${count} product hain, delete nahi hogi.`, ok: "" };

  const { data, error } = await supabase
    .from("categories")
    .delete()
    .eq("id", id)
    .select("id");

  if (error) return { error: `Delete nahi hui: ${error.message}`, ok: "" };
  if (!data?.length) return { error: "Delete nahi hui.", ok: "" };

  refresh();
  return { error: "", ok: "" };
}
