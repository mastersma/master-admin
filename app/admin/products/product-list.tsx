"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, RefreshCw, Search } from "lucide-react";
import { Icon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { deleteProduct, setStock } from "./actions";

export type Row = {
  id: string; name: string; sku: string; fabric: string; origin: string; colors: string[];
  price: number; mrp: number; stock: number; categoryId: string; vendorId: string; source: string; lowStock: number; image: string; sites: string[]; sync: Record<string, string>; storeCats: Record<string, string>;
};

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const pill = "inline-flex max-w-full items-center truncate rounded-full border border-border px-2.5 py-0.5 text-xs font-normal";

export function ProductList({
  rows, categories, vendors, sites,
}: {
  rows: Row[];
  categories: { id: string; name: string }[];
  vendors: { id: string; name: string }[];
  sites: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [stock, setStockFilter] = useState("");
  const [site, setSite] = useState("");
  const [vendor, setVendor] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const vendorName = new Map(vendors.map((v) => [v.id, v.name]));
  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  const q = search.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      (!q || [r.name, r.sku, r.fabric, r.origin, r.source].some((v) => v.toLowerCase().includes(q))) &&
      (!category || r.categoryId === category) &&
      (!site || r.sites.includes(site)) &&
      (!vendor || (vendor === "in-house" ? !r.vendorId : r.vendorId === vendor)) &&
      (!stock ||
        (stock === "out" ? r.stock <= 0 : stock === "low" ? r.stock > 0 && r.stock <= r.lowStock : r.stock > 0))
  );
  const filtering = !!(q || category || stock || site || vendor);

  // Ek product ko store(s) me bhejo. mode "stock" me sirf stock badalta hai.
  async function pushToStores(r: Row, mode?: "stock"): Promise<{ error?: string }> {
    const targets = mode ? r.sites : sites.map((s) => s.id);
    const failures: string[] = [];
    for (const siteId of targets) {
      try {
        // Bada product kai hisso me jata hai: "partial" aaye to wahin se dobara
        let out: { status: string; message?: string } = { status: "partial" };
        for (let part = 1; part <= 6 && out.status === "partial"; part++) {
          const res = await fetch("/api/sync-product", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ productId: r.id, siteId, mode }),
          });
          out = await res.json().catch(() => ({ status: "failed", message: `server ne jawab nahi diya (${res.status})` }));
        }
        if (out.status === "failed" || out.status === "partial") failures.push(`${siteName.get(siteId) ?? siteId}: ${out.message}`);
      } catch {
        failures.push(`${siteName.get(siteId) ?? siteId}: internet ya server error`);
      }
    }
    return failures.length ? { error: failures.join(" | ") } : {};
  }

  async function act(id: string, action: () => Promise<{ error?: string }>) {
    setBusy(id);
    setError("");
    try {
      const result = await action();
      if (result.error) setError(result.error);
      router.refresh(); // fail ho tab bhi, taaki store ka status naya dikhe
    } catch {
      setError("Server se jawab nahi mila.");
    }
    setBusy("");
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader
          title="Manage Products"
          subtitle={`${filtering ? `${shown.length} of ${rows.length}` : rows.length} products · Master me saved`}
        />
        <Link href="/admin/products/new" className="btn mb-6 w-full sm:w-auto"><Plus className="h-4 w-4" /> Add Product</Link>
      </div>

      <div className="mb-4 flex flex-col gap-3 xl:flex-row xl:justify-between">
        <div className="relative w-full xl:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input className="input pl-9" placeholder="Search by name, SKU, fabric, source..."
            aria-label="Search products" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
          <select className="input" aria-label="Category filter" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All Categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className="input" aria-label="Stock filter" value={stock} onChange={(e) => setStockFilter(e.target.value)}>
            <option value="">All Stock</option>
            <option value="in">In Stock</option>
            <option value="low">Low Stock</option>
            <option value="out">Out of Stock</option>
          </select>
          <select className="input" aria-label="Store filter" value={site} onChange={(e) => setSite(e.target.value)}>
            <option value="">All Stores</option>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select className="input" aria-label="Vendor filter" value={vendor} onChange={(e) => setVendor(e.target.value)}>
            <option value="">All Vendors</option>
            <option value="in-house">In-house (no vendor)</option>
            {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </div>
      </div>

      {error && <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {!shown.length ? (
        <p className="card p-10 text-center text-sm text-stone-500">
          {rows.length ? "Is search/filter me koi product nahi mila." : "Abhi koi product nahi hai."}
        </p>
      ) : (
        <div className="card overflow-hidden">
          <div className="hidden grid-cols-12 gap-3 border-b border-border/60 bg-muted/40 px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground md:grid">
            <div className="col-span-3">Product</div>
            <div className="col-span-2">Stores</div>
            <div className="col-span-1">Vendor</div>
            <div className="col-span-2">Category</div>
            <div className="col-span-1">Price</div>
            <div className="col-span-2">Stock</div>
            <div className="col-span-1 text-right">Actions</div>
          </div>
          <ul className="divide-y divide-border/60">
            {shown.map((r) => (
              <li key={r.id} className="grid grid-cols-2 gap-3 px-4 py-3 md:grid-cols-12 md:items-center">
                <Link href={`/admin/products/${r.id}`} className="col-span-2 flex min-w-0 items-center gap-3 md:col-span-3">
                  <span className="h-14 w-12 shrink-0 overflow-hidden rounded-md bg-muted">
                    {r.image && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.image} alt="" crossOrigin="anonymous" loading="lazy" className="h-full w-full object-cover" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="line-clamp-1 text-sm font-semibold hover:text-primary hover:underline">{r.name}</span>
                    <span className="block text-xs text-stone-500">
                      {r.fabric || "—"} · {r.origin || "—"}{r.sku ? ` · SKU ${r.sku}` : ""}
                    </span>
                    {r.source && <span className="block text-xs text-stone-500" title="Admin-only">Source: {r.source}</span>}
                    {!!r.colors.length && <span className="block text-xs text-rose-800">{r.colors.join(" · ")}</span>}
                  </span>
                </Link>
                <div className="col-span-2 flex flex-wrap gap-1 md:col-span-2">
                  {r.sites.length
                    ? r.sites.map((id) => {
                      const state = r.sync[id] ?? "pending";
                      const tone = state === "" ? "border-green-600/40 bg-green-50 text-green-800"
                        : state === "pending" ? "border-amber-500/50 bg-amber-50 text-amber-800" : "border-red-500/50 bg-red-50 text-red-700";
                      const title = state === "" ? "Store me pahunch gaya" : state === "pending" ? "Abhi store me nahi bheja. Sync dabaiye." : `Fail: ${state}`;
                      return <span key={id} title={title} className={`${pill} ${tone}`}>{siteName.get(id) ?? id}{state === "" ? " ✓" : state === "pending" ? " …" : " !"}</span>;
                    })
                    : <span className="text-xs text-stone-400">Koi store nahi</span>}
                </div>
                <div className="min-w-0 md:col-span-1">
                  {r.vendorId ? <span className={pill}>{vendorName.get(r.vendorId) ?? "Vendor"}</span>
                    : <span className="text-xs text-stone-400">In-house</span>}
                </div>
                <div className="min-w-0 md:col-span-2">
                  {r.sites.length ? (
                    <div className="flex flex-col items-start gap-1">
                      {r.sites.map((id) => (
                        <span key={id} className={pill} title={`${siteName.get(id) ?? id} ki category`}>
                          <span className="mr-1 text-stone-400">{(siteName.get(id) ?? id).slice(0, 5)}:</span>
                          {r.storeCats[id] || <span className="text-amber-700">chuni nahi</span>}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className={pill}>{categoryName.get(r.categoryId) ?? "No category"}</span>
                  )}
                </div>
                <div className="text-right text-sm md:col-span-1 md:text-left">
                  <span className="font-semibold">{inr(r.price)}</span>
                  {r.mrp > r.price && <span className="ml-1 text-xs text-stone-400 line-through md:ml-0 md:block">{inr(r.mrp)}</span>}
                </div>
                <div className="flex items-center gap-1 md:col-span-2">
                  <button aria-label="Decrease stock" disabled={busy === r.id || r.stock <= 0}
                    onClick={() => act(r.id, async () => { const res = await setStock(r.id, r.stock - 1); return res.error ? res : pushToStores(r, "stock"); })}
                    className="rounded-md border border-border px-2 py-1 text-xs hover:border-primary/50 disabled:opacity-40">−</button>
                  <span className="min-w-8 text-center text-sm font-semibold">{r.stock}</span>
                  <button aria-label="Increase stock" disabled={busy === r.id}
                    onClick={() => act(r.id, async () => { const res = await setStock(r.id, r.stock + 1); return res.error ? res : pushToStores(r, "stock"); })}
                    className="rounded-md border border-border px-2 py-1 text-xs hover:border-primary/50 disabled:opacity-40">+</button>
                  {r.stock <= 0 && <span className="ml-1 rounded-full bg-destructive px-2.5 py-0.5 text-xs font-semibold text-primary-foreground">Out</span>}
                </div>
                <div className="flex justify-end gap-1 md:col-span-1">
                  <Link href={`/admin/products/${r.id}`} aria-label={`Edit ${r.name}`} className="inline-flex h-10 w-10 items-center justify-center rounded-md hover:bg-accent hover:text-accent-foreground">
                    <Icon name="edit" className="h-4 w-4" />
                  </Link>
                  <button aria-label={`Sync ${r.name} to stores`} title="Stores me bhejo / dobara sync" disabled={busy === r.id}
                    onClick={() => act(r.id, () => pushToStores(r))}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-md hover:bg-accent hover:text-accent-foreground">
                    <RefreshCw className={`h-4 w-4 ${busy === r.id ? "animate-spin" : ""}`} />
                  </button>
                  <button aria-label={`Delete ${r.name}`} disabled={busy === r.id}
                    onClick={() => { if (confirm(`"${r.name}" delete karein?`)) act(r.id, () => deleteProduct(r.id)); }}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-md text-destructive hover:bg-accent">
                    <Icon name="trash" className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
