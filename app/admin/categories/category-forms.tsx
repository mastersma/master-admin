"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { deleteCategory, saveCategory } from "./actions";

type Row = { id: string; name: string; slug: string; description: string; products: number };
type Draft = { id?: string; name: string; slug: string; description: string };

export function CategoryList({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const q = search.trim().toLowerCase();
  const shown = rows.filter(
    (r) => !q || [r.name, r.slug, r.description].some((v) => v.toLowerCase().includes(q))
  );

  async function act(action: () => Promise<{ error?: string }>) {
    setBusy(true);
    setError("");
    try {
      const result = await action();
      if (result.error) setError(result.error);
      else {
        setDraft(null);
        router.refresh();
      }
    } catch {
      setError("Server se jawab nahi mila.");
    }
    setBusy(false);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (draft) act(() => saveCategory(draft));
  }

  const open = (d: Draft) => {
    setError("");
    setDraft(d);
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader title="Master ki apni categories" subtitle={`${rows.length} categories (store me nahi jaati, sirf Master filter ke liye)`} />
        <button className="btn mb-6 w-full sm:w-auto" onClick={() => open({ name: "", slug: "", description: "" })}>
          + Add Category
        </button>
      </div>

      <input className="input mb-4 sm:max-w-xs" placeholder="Search name, slug, description..."
        aria-label="Search categories" value={search} onChange={(e) => setSearch(e.target.value)} />

      {error && !draft && <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <div className="card overflow-hidden">
        <div className="hidden grid-cols-12 gap-3 border-b border-stone-200 bg-stone-50 px-4 py-3 text-xs font-semibold uppercase tracking-wider text-stone-500 md:grid">
          <div className="col-span-3">Name</div>
          <div className="col-span-3">Slug</div>
          <div className="col-span-4">Description</div>
          <div className="col-span-1">Products</div>
          <div className="col-span-1 text-right">Actions</div>
        </div>
        <ul className="divide-y divide-stone-100">
          {shown.map((r) => (
            <li key={r.id} className="grid grid-cols-3 gap-2 break-words px-4 py-3 text-sm md:grid-cols-12 md:items-center md:gap-3">
              <div className="col-span-2 min-w-0 font-semibold md:col-span-3">{r.name}</div>
              <div className="flex justify-end gap-1 md:order-last md:col-span-1">
                <button aria-label={`Edit ${r.name}`} className="inline-flex h-10 w-10 items-center justify-center rounded-md hover:bg-accent hover:text-accent-foreground"
                  onClick={() => open(r)}>
                  <Icon name="edit" className="h-4 w-4" />
                </button>
                <button aria-label={`Delete ${r.name}`} disabled={busy} className="inline-flex h-10 w-10 items-center justify-center rounded-md text-destructive hover:bg-accent"
                  onClick={() => { if (confirm(`"${r.name}" delete karein?`)) act(() => deleteCategory(r.id)); }}>
                  <Icon name="trash" className="h-4 w-4" />
                </button>
              </div>
              <div className="col-span-3 min-w-0 text-stone-500 md:col-span-3">{r.slug}</div>
              <div className="col-span-3 min-w-0 text-stone-500 md:col-span-4">{r.description || "—"}</div>
              <div className="col-span-3 md:col-span-1">
                <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-800">{r.products}</span>
                <span className="ml-1 text-xs text-stone-500 md:hidden">products</span>
              </div>
            </li>
          ))}
        </ul>
        {!shown.length && (
          <p className="p-10 text-center text-sm text-stone-500">
            {rows.length ? "Koi category nahi mili." : "Abhi koi category nahi hai."}
          </p>
        )}
      </div>

      {draft && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-stone-950/50 p-4">
          <form onSubmit={submit} role="dialog" aria-modal="true" aria-label="Category"
            className="card max-h-full w-full max-w-md space-y-4 overflow-y-auto p-6">
            <h2 className="font-serif text-xl font-bold text-rose-900">{draft.id ? "Edit Category" : "Add Category"}</h2>
            <label className="block text-sm font-medium">
              Name *
              <input className="input mt-1" required autoFocus value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </label>
            <label className="block text-sm font-medium">
              Slug (khali chhodenge to apne aap banega)
              <input className="input mt-1" value={draft.slug}
                onChange={(e) => setDraft({ ...draft, slug: e.target.value })} />
            </label>
            <label className="block text-sm font-medium">
              Description
              <textarea className="input mt-1" rows={3} value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
            </label>
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="px-4 py-3 text-sm text-stone-600" onClick={() => setDraft(null)}>Cancel</button>
              <button className="btn" disabled={busy}>{busy ? "Saving..." : draft.id ? "Save Changes" : "Add Category"}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
