"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";

export type CrudField = { key: string; label: string; required?: boolean; multiline?: boolean };
export type CrudRow = { id: string } & Record<string, string>;
type Result = { error?: string };

// Vendors aur Sources, dono ke liye ek hi chhota add/edit/delete screen
export function SimpleCrud({
  title, noun, fields, rows, save, remove,
}: {
  title: string;
  noun: string;
  fields: CrudField[];
  rows: CrudRow[];
  save: (draft: Record<string, string>) => Promise<Result>;
  remove: (id: string) => Promise<Result>;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const q = search.trim().toLowerCase();
  const shown = rows.filter((r) => !q || fields.some((f) => (r[f.key] ?? "").toLowerCase().includes(q)));

  async function act(action: () => Promise<Result>) {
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

  const blank = () => Object.fromEntries(fields.map((f) => [f.key, ""]));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (draft) act(() => save(draft));
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader title={title} subtitle={`${rows.length} ${noun}`} />
        <button className="btn mb-6 w-full sm:w-auto" onClick={() => { setError(""); setDraft(blank()); }}>
          + Add {noun}
        </button>
      </div>
      <input className="input mb-4 sm:max-w-xs" placeholder="Search..." aria-label={`Search ${title}`}
        value={search} onChange={(e) => setSearch(e.target.value)} />
      {error && !draft && <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <div className="card overflow-hidden">
        <ul className="divide-y divide-stone-100">
          {shown.map((r) => (
            <li key={r.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
              <div className="min-w-0 break-words">
                <p className="font-semibold">{r[fields[0].key]}</p>
                {fields.slice(1).filter((f) => r[f.key]).map((f) => (
                  <p key={f.key} className="text-xs text-stone-500">{f.label}: {r[f.key]}</p>
                ))}
              </div>
              <div className="flex shrink-0 gap-1">
                <button aria-label={`Edit ${r[fields[0].key]}`} className="inline-flex h-10 w-10 items-center justify-center rounded-md hover:bg-accent hover:text-accent-foreground"
                  onClick={() => { setError(""); setDraft({ ...r }); }}>
                  <Icon name="edit" className="h-4 w-4" />
                </button>
                <button aria-label={`Delete ${r[fields[0].key]}`} disabled={busy} className="inline-flex h-10 w-10 items-center justify-center rounded-md text-destructive hover:bg-accent"
                  onClick={() => { if (confirm(`"${r[fields[0].key]}" delete karein?`)) act(() => remove(r.id)); }}>
                  <Icon name="trash" className="h-4 w-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
        {!shown.length && (
          <p className="p-10 text-center text-sm text-stone-500">
            {rows.length ? "Kuch nahi mila." : `Abhi koi ${noun} nahi hai.`}
          </p>
        )}
      </div>

      {draft && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-stone-950/50 p-4">
          <form onSubmit={submit} role="dialog" aria-modal="true" aria-label={noun}
            className="card max-h-full w-full max-w-md space-y-4 overflow-y-auto p-6">
            <h2 className="font-serif text-xl font-bold text-rose-900">{draft.id ? `Edit ${noun}` : `Add ${noun}`}</h2>
            {fields.map((f) => (
              <label key={f.key} className="block text-sm font-medium">
                {f.label}{f.required ? " *" : ""}
                {f.multiline ? (
                  <textarea className="input mt-1" rows={3} value={draft[f.key] ?? ""}
                    onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
                ) : (
                  <input className="input mt-1" required={f.required} value={draft[f.key] ?? ""}
                    onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
                )}
              </label>
            ))}
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="px-4 py-3 text-sm text-stone-600" onClick={() => setDraft(null)}>Cancel</button>
              <button className="btn" disabled={busy}>{busy ? "Saving..." : "Save"}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
