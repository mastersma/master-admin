"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/page-header";

export type StoreCatRow = { id: string; name: string; slug: string; products: number };
export type StoreBlock = { id: string; name: string; categories: StoreCatRow[] };

// Teeno stores ki apni categories (naam + slug). Sync dabane par store se taza list aati hai.
export function StoreCategories({ stores }: { stores: StoreBlock[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [results, setResults] = useState<{ ok: boolean; text: string }[]>([]);
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();

  async function syncAll() {
    setResults([]);
    const out: { ok: boolean; text: string }[] = [];
    for (const [i, s] of stores.entries()) {
      setBusy(`${s.name} se categories la raha hai (${i + 1}/${stores.length})...`);
      try {
        const res = await fetch("/api/sync-categories", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ siteId: s.id }),
        });
        const r = await res.json().catch(() => ({ ok: false, message: `server ne jawab nahi diya (${res.status})` }));
        out.push(r.ok ? { ok: true, text: `${s.name}: ${r.count} categories aayi` } : { ok: false, text: `${s.name}: ${r.message}` });
      } catch {
        out.push({ ok: false, text: `${s.name}: internet ya server error` });
      }
    }
    setResults(out);
    setBusy("");
    router.refresh();
  }

  return (
    <section className="mb-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader title="Categories" subtitle="Teeno stores ki apni categories aur slug" />
        <button className="btn mb-6 inline-flex w-full items-center justify-center gap-2 sm:w-auto" disabled={!!busy} onClick={syncAll}>
          <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} /> Stores se sync karo
        </button>
      </div>

      {busy && <p role="status" className="mb-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{busy}</p>}
      {results.map((r, i) => (
        <p key={i} role="status" className={`mb-2 rounded-xl p-3 text-sm ${r.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>{r.text}</p>
      ))}

      <input className="input mb-4 sm:max-w-xs" placeholder="Category ya slug dhundhiye..." aria-label="Search store categories"
        value={search} onChange={(e) => setSearch(e.target.value)} />

      <div className="grid gap-4 lg:grid-cols-3">
        {stores.map((s) => {
          const shown = s.categories.filter((c) => !q || c.name.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q));
          return (
            <div key={s.id} className="card overflow-hidden">
              <div className="flex items-center justify-between border-b border-border/60 bg-muted/40 px-4 py-3">
                <h2 className="text-sm font-semibold">{s.name}</h2>
                <span className="text-xs text-muted-foreground">{s.categories.length} categories</span>
              </div>
              {shown.length ? (
                <ul className="divide-y divide-border/60">
                  {shown.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{c.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">/{c.slug}</span>
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">{c.products} product</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                  {s.categories.length ? "Kuch nahi mila." : "Abhi sync nahi hui. Upar “Stores se sync karo” dabaiye."}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
