"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  HIGHLIGHT_HINTS, HIGHLIGHT_KEYS, SIZES, emptyContent, slugify,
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
  initial, sites, categories, vendors, sources, photos: initialPhotos, videoPreview,
}: {
  videoPreview: string;
  initial: ProductData;
  sites: Site[];
  categories: { id: string; name: string }[];
  vendors: { id: string; name: string }[];
  sources: { id: string; name: string }[];
  photos: Photo[];
}) {
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [photos, setPhotos] = useState(initialPhotos);
  const [tab, setTab] = useState(sites[0]?.id ?? "");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notes, setNotes] = useState("");
  const [link, setLink] = useState("");
  const [video, setVideo] = useState(videoPreview);

  const content = (id: string) => data.sites[id] ?? emptyContent;
  const set = (patch: Partial<ProductData>) => setData((d) => ({ ...d, ...patch }));
  const setSite = (id: string, patch: Partial<SiteContent>) =>
    setData((d) => ({ ...d, sites: { ...d.sites, [id]: { ...(d.sites[id] ?? emptyContent), ...patch } } }));

  const input = (key: keyof ProductData, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input className="input" value={data[key] as string} onChange={(e) => set({ [key]: e.target.value })} {...props} />
  );

  async function uploadBlob(blob: Blob) {
    const target = await createUpload(blob.type);
    if (!target.url || !target.key) throw new Error(target.error);
    const res = await fetch(target.url, { method: "PUT", headers: { "Content-Type": blob.type }, body: blob });
    if (!res.ok) throw new Error(`Upload fail hua (${res.status}).`);
    return target.key;
  }

  async function addPhoto(source: Blob) {
    const blob = await shrink(source, 1600, "image/webp", 0.82);
    const key = await uploadBlob(blob);
    setPhotos((p) => [...p, { key, url: URL.createObjectURL(blob) }]);
    setData((d) => ({ ...d, images: [...d.images, key] }));
  }

  async function work(label: string, job: () => Promise<void>) {
    setError("");
    setBusy(label);
    try {
      await job();
    } catch (e) {
      setError((e as Error).message || "Kaam nahi hua. Dobara try kijiye.");
    }
    setBusy("");
  }

  const addPhotos = (files: File[]) =>
    work("Photo upload ho rahi hai...", async () => {
      for (const [i, file] of files.entries()) {
        setBusy(`Photo ${i + 1}/${files.length} upload ho rahi hai...`);
        await addPhoto(file);
      }
    });

  const importPhoto = () =>
    work("Link se photo la rahe hain...", async () => {
      const res = await fetch("/api/import-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: link.trim() }),
      });
      if (!res.ok) throw new Error((await res.json()).error);
      await addPhoto(await res.blob());
      setLink("");
    });

  const addVideo = (file: File) =>
    work("Video upload ho rahi hai...", async () => {
      if (file.size > 50 * 1024 * 1024) throw new Error("Video 50 MB se chhoti rakhiye.");
      const key = await uploadBlob(file);
      setVideo(URL.createObjectURL(file));
      set({ video_url: key });
    });

  function removePhoto(key: string) {
    setPhotos((p) => p.filter((x) => x.key !== key));
    set({ images: data.images.filter((x) => x !== key) });
  }

  function makeFirst(key: string) {
    set({ images: [key, ...data.images.filter((x) => x !== key)] });
  }

  // Ek store ke liye AI. fillDetails true ho to common fields bhi bharo.
  async function generate(site: Site, image: string, avoid: string[], fillDetails: boolean) {
    const res = await fetch("/api/generate-listing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        image,
        notes,
        brand: site.name,
        categories: categories.map((c) => c.name),
        facts: {
          name: data.name, fabric: data.fabric, origin: data.origin, colors: data.colors,
          material: data.material, pattern: data.pattern,
          category: categories.find((c) => c.id === data.category_id)?.name,
        },
        avoid,
      }),
    });
    const out = await res.json().catch(() => ({ error: `AI ne jawab nahi diya (${res.status}).` }));
    if (!res.ok) throw new Error(out.error);
    const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
    const title = text(out.title);
    setSite(site.id, {
      title,
      slug: slugify(title),
      description: text(out.description),
      meta_title: text(out.meta_title),
      meta_description: text(out.meta_description),
    });
    if (fillDetails) {
      setData((d) => {
        const highlights = { ...d.highlights };
        for (const k of HIGHLIGHT_KEYS) {
          const value = text(out.highlights?.[k]);
          if (value) highlights[k] = value;
        }
        highlights.net_quantity ||= "1";
        highlights.country_of_origin ||= "India";
        // Brand har store ka apna naam hai, common highlights me save nahi karte
        delete highlights.brand;
        const category = categories.find((c) => c.name.toLowerCase() === text(out.category).toLowerCase());
        const occasion = Array.isArray(out.occasion) ? out.occasion.map(text).filter(Boolean).join(", ") : "";
        const gender = text(out.gender).toLowerCase();
        return {
          ...d,
          highlights,
          name: title || d.name,
          description: text(out.description) || d.description,
          category_id: d.category_id || category?.id || "",
          fabric: text(out.fabric) || d.fabric,
          origin: text(out.origin) || d.origin,
          colors: d.colors || text(out.color),
          occasion: occasion || d.occasion,
          material: text(out.material) || d.material,
          pattern: text(out.pattern) || d.pattern,
          gender: ["female", "male", "unisex"].includes(gender) ? gender : d.gender,
        };
      });
    }
    return title;
  }

  const writeWithAi = (only?: Site) =>
    work("AI shuru ho raha hai...", async () => {
      const first = photos.find((p) => p.key === data.images[0]);
      if (!first) throw new Error("Pehle photo upload kijiye.");
      const targets = only ? [only] : sites.filter((s) => content(s.id).enabled);
      if (!targets.length) throw new Error("Pehle store tick kijiye.");
      const original = await (await fetch(first.url, { cache: "no-store" })).blob();
      const image = await toDataUrl(await shrink(original, 768, "image/jpeg", 0.75));
      const used = sites.filter((s) => !targets.includes(s)).map((s) => content(s.id).title).filter(Boolean);
      for (const [i, target] of targets.entries()) {
        setBusy(`AI ${target.name} ke liye likh raha hai (${i + 1}/${targets.length}, 1 minute tak lag sakta hai)...`);
        used.push(await generate(target, image, used, !only && i === 0));
      }
    });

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

  const margin = Number(data.price) - Number(data.buy_price);
  const sizes = data.sizes.split(",").map((x) => x.trim()).filter(Boolean);
  const toggleSize = (size: string) =>
    set({ sizes: (sizes.includes(size) ? sizes.filter((x) => x !== size) : [...sizes, size]).join(", ") });

  const status = (
    <div role="status" className="space-y-2">
      {busy && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{busy}</p>}
      {error && <p className="break-words rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    </div>
  );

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
              onChange={(e) => { if (e.target.files?.length) addPhotos(Array.from(e.target.files)); e.target.value = ""; }} />
          </label>
        </div>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input className="input" aria-label="Photo link" placeholder="Ya photo ka public link paste kijiye"
            value={link} onChange={(e) => setLink(e.target.value)} />
          <button type="button" className="btn shrink-0" disabled={!!busy || !link.trim()} onClick={importPhoto}>
            Import from URL
          </button>
        </div>
      </section>

      <section className="rounded-2xl border-2 border-dashed border-rose-200 bg-rose-50/60 p-4 sm:p-6">
        <h2 className="font-serif text-lg font-bold text-rose-900">✨ AI listing generator</h2>
        <p className="mt-1 text-sm text-stone-600">Photo daaliye, store tick kijiye, button dabaiye. Save se pehle sab check kar lijiye.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {sites.map((s) => (
            <label key={s.id} className="flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-medium">
              <input type="checkbox" className="h-5 w-5 accent-rose-800" checked={content(s.id).enabled}
                onChange={(e) => { setSite(s.id, { enabled: e.target.checked }); setTab(s.id); }} />
              {s.name}
            </label>
          ))}
        </div>
        <textarea className="input mt-3" rows={2} aria-label="AI notes" value={notes} onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional notes, jaise: maroon Banarasi silk saree with gold zari border, bridal" />
        <button type="button" className="btn mt-3 w-full sm:w-auto" disabled={!!busy} onClick={() => writeWithAi()}>
          ✨ Generate with AI
        </button>
        <p className="mt-2 text-xs text-amber-800">Fabric jaisi cheezein AI ka andaza hain. Save se pehle zaroor check kijiye.</p>
        <div className="mt-2">{status}</div>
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
        <Field label="SKU (khali chhodenge to apne aap banega)">{input("sku")}</Field>
        <Field label="Price ₹ *">{input("price", { inputMode: "decimal" })}</Field>
        <Field label="MRP ₹">{input("mrp", { inputMode: "decimal" })}</Field>

        <div className="grid gap-4 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:col-span-2 sm:grid-cols-2">
          <p className="text-xs font-semibold uppercase text-amber-800 sm:col-span-2">Admin only: store par kabhi nahi dikhega</p>
          <Field label="Vendor">
            <select className="input" value={data.vendor_id} onChange={(e) => set({ vendor_id: e.target.value })}>
              <option value="">In-house (no vendor)</option>
              {vendors.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
          <Field label="Product source">
            <select className="input" value={data.product_source_id} onChange={(e) => set({ product_source_id: e.target.value })}>
              <option value="">Koi source nahi</option>
              {sources.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
          <Field label="Buy price ₹">{input("buy_price", { inputMode: "decimal" })}</Field>
          {data.buy_price && data.price && Number.isFinite(margin) && (
            <p className={`text-sm font-semibold sm:col-span-2 ${margin < 0 ? "text-red-600" : "text-green-700"}`}>
              Margin ₹{margin.toLocaleString("en-IN")} (shipping aur payment charge se pehle)
            </p>
          )}
        </div>

        <Field label="Fabric">{input("fabric", { placeholder: "Pure Silk" })}</Field>
        <Field label="Origin">{input("origin", { placeholder: "Varanasi, UP" })}</Field>
        <div className="sm:col-span-2">
          <Field label="Description">
            <textarea rows={5} className="input" value={data.description} onChange={(e) => set({ description: e.target.value })} />
          </Field>
        </div>
        <Field label="Colours (comma se alag)">{input("colors", { placeholder: "Maroon, Gold" })}</Field>
        <Field label="Occasion (comma se alag)">{input("occasion", { placeholder: "Wedding, Festive" })}</Field>

        <div className="sm:col-span-2">
          <p className="text-sm font-medium text-stone-700">Sizes</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {SIZES.map((size) => (
              <button key={size} type="button" aria-pressed={sizes.includes(size)} onClick={() => toggleSize(size)}
                className={`rounded-full border px-4 py-2 text-sm ${sizes.includes(size) ? "border-rose-800 bg-rose-800 text-white" : "border-stone-300"}`}>
                {size}
              </button>
            ))}
          </div>
        </div>

        <Field label="Gender">
          <select className="input" value={data.gender} onChange={(e) => set({ gender: e.target.value })}>
            <option value="female">Female</option><option value="male">Male</option><option value="unisex">Unisex</option>
          </select>
        </Field>
        <Field label="Age group">
          <select className="input" value={data.age_group} onChange={(e) => set({ age_group: e.target.value })}>
            <option value="adult">Adult</option><option value="kids">Kids</option><option value="toddler">Toddler</option>
          </select>
        </Field>
        <Field label="Material">{input("material", { placeholder: "Silk" })}</Field>
        <Field label="Pattern">{input("pattern", { placeholder: "Zari Border" })}</Field>

        <Field label="Stock *">{input("stock_quantity", { inputMode: "numeric" })}</Field>
        <Field label="Low stock alert at">{input("low_stock_threshold", { inputMode: "numeric" })}</Field>
        <Field label="Weight (gram)">{input("weight_grams", { inputMode: "numeric" })}</Field>
        <div className="flex items-center gap-6 self-end py-3 text-sm">
          {([["featured", "Featured"], ["in_stock", "In stock"]] as const).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2">
              <input type="checkbox" className="h-5 w-5 accent-rose-800" checked={data[key]}
                onChange={(e) => set({ [key]: e.target.checked })} />
              {label}
            </label>
          ))}
        </div>

        <div className="space-y-2 sm:col-span-2">
          <p className="text-sm font-medium text-stone-700">Product video (optional)</p>
          {video && <video src={video} controls className="max-h-64 rounded-xl" />}
          <input type="file" aria-label="Video upload" accept="video/mp4,video/webm" className="block w-full text-sm" disabled={!!busy}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) addVideo(f); e.target.value = ""; }} />
          {data.video_url.startsWith("videos/") ? (
            <button type="button" className="text-sm text-red-600" onClick={() => { setVideo(""); set({ video_url: "" }); }}>
              Video hatao
            </button>
          ) : (
            <input className="input" aria-label="Video link" placeholder="Ya https://... .mp4 link" value={data.video_url}
              onChange={(e) => { setVideo(e.target.value); set({ video_url: e.target.value }); }} />
          )}
        </div>
        <details open className="sm:col-span-2">
          <summary className="cursor-pointer py-2 text-sm font-semibold">Product Highlights</summary>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {HIGHLIGHT_KEYS.filter((k) => k !== "brand").map((k) => (
              <Field key={k} label={k.replaceAll("_", " ")}>
                <input className="input" placeholder={`e.g. ${HIGHLIGHT_HINTS[k]}`} value={data.highlights[k] ?? ""}
                  onChange={(e) => set({ highlights: { ...data.highlights, [k]: e.target.value } })} />
              </Field>
            ))}
          </div>
        </details>
      </section>

      <section className="card p-4 sm:p-6">
        <h2 className="font-semibold">Har store ka SEO</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {sites.map((s) => (
            <button key={s.id} type="button" onClick={() => setTab(s.id)}
              className={`rounded-xl border px-3 py-2.5 text-sm font-medium ${tab === s.id ? "border-rose-700 bg-rose-50" : "border-stone-300"}`}>
              {s.name} {content(s.id).enabled ? "✓" : ""}
            </button>
          ))}
        </div>

        {site && (c.enabled ? (
          <div className="mt-4 space-y-4">
            <button type="button" disabled={!!busy} onClick={() => writeWithAi(site)} className="btn w-full sm:w-auto">
              ✨ Sirf {site.name} ka SEO dobara likho
            </button>
            <p className="rounded-xl bg-stone-100 p-3 text-sm text-stone-700">Brand: <b>{site.name}</b> (apne aap)</p>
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
          <p className="mt-4 text-sm text-stone-500">{site.name} me bhejna hai to upar AI box me tick kijiye.</p>
        ))}
      </section>

      {status}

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
