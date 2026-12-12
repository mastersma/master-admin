"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  HIGHLIGHT_KEYS, emptyContent, slugify,
  type ProductData, type Site, type SiteContent,
} from "@/lib/product-types";
import { createUpload, deleteProduct, saveProduct } from "./actions";

type Photo = { key: string; url: string };

async function shrink(source: Blob, maxSide: number, type: string, quality: number) {
  const bitmap = await createImageBitmap(source);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const make = (t: string) =>
    new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Photo process nahi hui."))), t, quality)
    );
  const blob = await make(type);
  // Kuch phones webp nahi bana paate, tab jpeg
  return blob.type === type ? blob : make("image/jpeg");
}

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsDataURL(blob);
  });

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm font-medium text-stone-700">
      {label}
      <div className="mt-1 font-normal">{children}</div>
    </label>
  );
}

export function ProductForm({
  initial, sites, categories, photos: initialPhotos,
}: {
  initial: ProductData;
  sites: Site[];
  categories: { id: string; name: string }[];
  photos: Photo[];
}) {
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [photos, setPhotos] = useState(initialPhotos);
  const [tab, setTab] = useState(sites[0]?.id ?? "");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const content = (id: string) => data.sites[id] ?? emptyContent;
  const set = (patch: Partial<ProductData>) => setData((d) => ({ ...d, ...patch }));
  const setSite = (id: string, patch: Partial<SiteContent>) =>
    setData((d) => ({ ...d, sites: { ...d.sites, [id]: { ...(d.sites[id] ?? emptyContent), ...patch } } }));

  const input = (key: keyof ProductData, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input className="input" value={data[key] as string} onChange={(e) => set({ [key]: e.target.value })} {...props} />
  );

  async function addPhotos(files: FileList) {
    setError("");
    try {
      for (const [i, file] of Array.from(files).entries()) {
        setBusy(`Photo ${i + 1}/${files.length} upload ho rahi hai...`);
        const blob = await shrink(file, 1600, "image/webp", 0.82);
        const target = await createUpload(blob.type);
        if (!target.url || !target.key) throw new Error(target.error);
        const res = await fetch(target.url, { method: "PUT", headers: { "Content-Type": blob.type }, body: blob });
        if (!res.ok) throw new Error(`Upload fail hua (${res.status}).`);
        const key = target.key;
        setPhotos((p) => [...p, { key, url: URL.createObjectURL(blob) }]);
        setData((d) => ({ ...d, images: [...d.images, key] }));
      }
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy("");
  }

  function removePhoto(key: string) {
    setPhotos((p) => p.filter((x) => x.key !== key));
    set({ images: data.images.filter((x) => x !== key) });
  }

  function makeFirst(key: string) {
    set({ images: [key, ...data.images.filter((x) => x !== key)] });
  }

  async function writeWithAi(site: Site) {
    setError("");
    const first = photos.find((p) => p.key === data.images[0]);
    if (!first) return setError("Pehle photo upload kijiye.");
    setBusy(`AI ${site.name} ke liye likh raha hai (1 minute tak lag sakta hai)...`);
    try {
      const original = await (await fetch(first.url, { cache: "no-store" })).blob();
      const image = await toDataUrl(await shrink(original, 768, "image/jpeg", 0.75));
      const res = await fetch("/api/generate-listing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          image,
          brand: site.name,
          facts: {
            name: data.name, fabric: data.fabric, origin: data.origin, colors: data.colors,
            category: categories.find((c) => c.id === data.category_id)?.name,
          },
          avoid: sites.filter((s) => s.id !== site.id).map((s) => content(s.id).title).filter(Boolean),
        }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error);
      const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
      setSite(site.id, {
        title: text(out.title),
        slug: slugify(text(out.title)),
        description: text(out.description),
        meta_title: text(out.meta_title),
        meta_description: text(out.meta_description),
      });
      // Common details sirf khali jagah par bharo
      setData((d) => {
        const highlights = { ...d.highlights };
        for (const k of HIGHLIGHT_KEYS) if (!highlights[k]) highlights[k] = text(out.highlights?.[k]);
        return {
          ...d,
          highlights,
          name: d.name || text(out.title),
          fabric: d.fabric || text(out.fabric),
          origin: d.origin || text(out.origin),
          colors: d.colors || text(out.color),
        };
      });
    } catch (e) {
      setError((e as Error).message || "AI se jawab nahi mila.");
    }
    setBusy("");
  }

  async function run(label: string, action: () => Promise<{ error?: string }>) {
    setError("");
    setBusy(label);
    try {
      const result = await action();
      if (result.error) setError(result.error);
      else {
        // Next.js purane page ko yaad rakhta hai, isliye naya form khali karo
        if (!data.id) {
          setData(initial);
          setPhotos(initialPhotos);
        }
        setBusy("");
        router.push("/admin/products");
        router.refresh();
        return;
      }
    } catch {
      setError("Server se jawab nahi mila. Internet check karke dobara try kijiye.");
    }
    setBusy("");
  }

  const site = sites.find((s) => s.id === tab);
  const c = content(tab);

  return (
    <div className="space-y-4">
      <section className="card p-4 sm:p-6">
        <h2 className="font-semibold">Photos</h2>
        <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-5">
          {data.images.map((key, i) => (
            <div key={key}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photos.find((p) => p.key === key)?.url} alt="" crossOrigin="anonymous"
                className="aspect-[3/4] w-full rounded-xl bg-stone-100 object-cover" />
              <div className="mt-1 flex justify-between text-xs">
                {i === 0 ? <span className="text-stone-500">Main</span> : (
                  <button type="button" onClick={() => makeFirst(key)} className="py-1 text-stone-600">Main banao</button>
                )}
                <button type="button" onClick={() => removePhoto(key)} className="py-1 text-red-600">Hatao</button>
              </div>
            </div>
          ))}
          <label className="flex aspect-[3/4] cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-stone-300 text-center text-sm text-stone-500">
            + Photo
            <input type="file" accept="image/*" multiple className="sr-only" disabled={!!busy}
              onChange={(e) => { if (e.target.files?.length) addPhotos(e.target.files); }} />
          </label>
        </div>
      </section>

      <section className="card grid gap-4 p-4 sm:grid-cols-2 sm:p-6">
        <h2 className="font-semibold sm:col-span-2">Product details (sab stores me same)</h2>
        <Field label="Naam *">{input("name")}</Field>
        <Field label="Category">
          <select className="input" value={data.category_id} onChange={(e) => set({ category_id: e.target.value })}>
            <option value="">No category</option>
            {categories.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </Field>
        <Field label="Price ₹ *">{input("price", { inputMode: "decimal" })}</Field>
        <Field label="MRP ₹">{input("mrp", { inputMode: "decimal" })}</Field>
        <Field label="Stock">{input("stock_quantity", { inputMode: "numeric" })}</Field>
        <Field label="SKU">{input("sku")}</Field>
        <Field label="Fabric">{input("fabric")}</Field>
        <Field label="Origin">{input("origin")}</Field>
        <Field label="Colours (comma se alag)">{input("colors")}</Field>
        <Field label="Sizes (comma se alag)">{input("sizes")}</Field>
        <Field label="Weight (gram)">{input("weight_grams", { inputMode: "numeric" })}</Field>
        <label className="flex items-center gap-2 self-end py-3 text-sm">
          <input type="checkbox" className="h-5 w-5 accent-rose-800" checked={data.featured}
            onChange={(e) => set({ featured: e.target.checked })} />
          Featured product
        </label>
        <details className="sm:col-span-2">
          <summary className="cursor-pointer py-2 text-sm font-semibold">Highlights (25 fields)</summary>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {HIGHLIGHT_KEYS.map((k) => (
              <Field key={k} label={k.replaceAll("_", " ")}>
                <input className="input" value={data.highlights[k] ?? ""}
                  onChange={(e) => set({ highlights: { ...data.highlights, [k]: e.target.value } })} />
              </Field>
            ))}
          </div>
        </details>
      </section>

      <section className="card p-4 sm:p-6">
        <h2 className="font-semibold">Stores aur SEO</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {sites.map((s) => (
            <div key={s.id}
              className={`flex items-center gap-2 rounded-xl border px-3 ${tab === s.id ? "border-rose-700 bg-rose-50" : "border-stone-300"}`}>
              <input type="checkbox" aria-label={`${s.name} me bhejein`} className="h-5 w-5 accent-rose-800"
                checked={content(s.id).enabled}
                onChange={(e) => { setSite(s.id, { enabled: e.target.checked }); setTab(s.id); }} />
              <button type="button" onClick={() => setTab(s.id)} className="py-2.5 text-sm font-medium">{s.name}</button>
            </div>
          ))}
        </div>

        {site && (c.enabled ? (
          <div className="mt-4 space-y-4">
            <button type="button" disabled={!!busy} onClick={() => writeWithAi(site)} className="btn w-full sm:w-auto">
              ✨ AI se likho ({site.name})
            </button>
            <Field label="Title *">
              <input className="input" value={c.title} onChange={(e) => setSite(tab, { title: e.target.value })}
                onBlur={() => !c.slug && setSite(tab, { slug: slugify(c.title) })} />
            </Field>
            <Field label="Slug * (page ka address)">
              <input className="input" value={c.slug} onChange={(e) => setSite(tab, { slug: e.target.value })} />
            </Field>
            <Field label="Description *">
              <textarea rows={7} className="input" value={c.description} onChange={(e) => setSite(tab, { description: e.target.value })} />
            </Field>
            <Field label={`Meta title (${c.meta_title.length})`}>
              <input className="input" value={c.meta_title} onChange={(e) => setSite(tab, { meta_title: e.target.value })} />
            </Field>
            <Field label={`Meta description (${c.meta_description.length})`}>
              <textarea rows={3} className="input" value={c.meta_description} onChange={(e) => setSite(tab, { meta_description: e.target.value })} />
            </Field>
            <Field label="Canonical (khali chhod sakte hain)">
              <input className="input" value={c.canonical} onChange={(e) => setSite(tab, { canonical: e.target.value })} />
            </Field>
          </div>
        ) : (
          <p className="mt-4 text-sm text-stone-500">{site.name} me bhejna hai to upar tick kijiye.</p>
        ))}
      </section>

      <div role="status" className="space-y-2">
        {busy && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{busy}</p>}
        {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn flex-1 sm:flex-none" disabled={!!busy}
          onClick={() => run("Save ho raha hai...", () => saveProduct(data))}>
          Save product
        </button>
        <Link href="/admin/products" className="px-3 py-3 text-sm text-stone-600">Cancel</Link>
        {data.id && (
          <button type="button" disabled={!!busy} className="ml-auto px-3 py-3 text-sm font-medium text-red-600"
            onClick={() => { if (confirm("Ye product delete karein?")) run("Delete ho raha hai...", () => deleteProduct(data.id!)); }}>
            Delete
          </button>
        )}
      </div>
    </div>
  );
}
