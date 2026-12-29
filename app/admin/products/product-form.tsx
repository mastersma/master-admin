"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Link2, Loader2, Plus, Sparkles, Trash2, Upload, Wand2 } from "lucide-react";
import {
  HIGHLIGHT_HINTS, HIGHLIGHT_KEYS, SIZES, emptyContent, slugify,
  type ProductData, type Site, type SiteContent, type StoreCategory, type VariantData,
} from "@/lib/product-types";
import { findPresetByName } from "@/lib/color-presets";
import ColourVariantModal from "@/components/admin/colour-variant-modal";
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

function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`grid gap-1.5 text-sm font-medium leading-none ${className}`}>
      {label}
      <div className="font-normal">{children}</div>
    </label>
  );
}

const hint = "text-xs text-muted-foreground";
const panel = "grid gap-3 rounded-lg border border-border/60 p-3";

export function ProductForm({
  initial, sites, storeCategories, categories, vendors, sources, photos: initialPhotos, videoPreview,
}: {
  videoPreview: string;
  storeCategories: StoreCategory[];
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
  const [editing, setEditing] = useState("");

  const content = (id: string) => data.sites[id] ?? emptyContent;
  const set = (patch: Partial<ProductData>) => setData((d) => ({ ...d, ...patch }));
  const storeCats = (siteId: string) => storeCategories.filter((c) => c.site_id === siteId);

  // AI se is store ki category chuno (title/description dekh kar)
  // Internet ya server ka connection toote to do baar aur koshish karo
  async function fetchAgain(url: string, init: RequestInit) {
    for (let tries = 1; ; tries++) {
      try {
        return await fetch(url, init);
      } catch {
        if (tries === 3) throw new Error("Server se connection toot gaya. Internet check karke dobara dabaiye.");
        await new Promise((r) => setTimeout(r, 3_000));
      }
    }
  }

  async function pickCategory(siteId: string) {
    const c = content(siteId);
    const res = await fetchAgain("/api/pick-category", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: c.title || data.name, description: c.description || data.description,
        fabric: data.fabric, pattern: data.pattern, colors: data.colors,
        categories: storeCats(siteId),
      }),
    });
    const out = await res.json().catch(() => ({ error: `AI ne jawab nahi diya (${res.status}).` }));
    if (!res.ok) throw new Error(`${sites.find((x) => x.id === siteId)?.name ?? siteId}: ${out.error}`);
    setSite(siteId, { store_category_id: String(out.id) });
  }

  const pickCategoryWithAi = (siteId: string) => work("AI category chun raha hai...", () => pickCategory(siteId));

  const pickAllCategoriesWithAi = () =>
    work("AI category chun raha hai...", async () => {
      const targets = sites.filter((s) => content(s.id).enabled && storeCats(s.id).length);
      if (!targets.length) throw new Error("Pehle store tick kijiye (aur Categories page par sync karwaiye).");
      for (const [i, s] of targets.entries()) {
        setBusy(`AI ${s.name} ki category chun raha hai (${i + 1}/${targets.length})...`);
        await pickCategory(s.id);
      }
    });

  const setSite = (id: string, patch: Partial<SiteContent>) =>
    setData((d) => ({ ...d, sites: { ...d.sites, [id]: { ...(d.sites[id] ?? emptyContent), ...patch } } }));

  const input = (key: keyof ProductData, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input className="input" value={data[key] as string} onChange={(e) => set({ [key]: e.target.value })} {...props} />
  );

  async function uploadBlob(blob: Blob) {
    const target = await createUpload(blob.type);
    if (!target.url || !target.key) throw new Error(target.error);
    const res = await fetch(target.url, { method: "PUT", headers: { "Content-Type": blob.type }, body: blob }).catch(() => {
      throw new Error("File storage (R2) tak upload nahi pahuncha. R2 bucket ki CORS setting aur internet check kijiye.");
    });
    if (!res.ok) throw new Error(`Upload fail hua (${res.status}).`);
    return target.key;
  }

  async function addPhoto(source: Blob) {
    const blob = await shrink(source, 1600, "image/webp", 0.82);
    const key = await uploadBlob(blob);
    setPhotos((p) => [...p, { key, url: URL.createObjectURL(blob) }]);
    setData((d) => ({ ...d, images: [...d.images, key] }));
    return key;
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

  // Color ke andar se upload: photo product me bhi judti hai aur isi color par tick bhi hoti hai
  const addVariantPhotos = (variantKey: string, files: File[]) =>
    work("Photo upload ho rahi hai...", async () => {
      for (const file of files) {
        const key = await addPhoto(file);
        setData((d) => ({ ...d, variants: d.variants.map((v) => (v.key === variantKey ? { ...v, images: [...v.images, key] } : v)) }));
      }
    });

  const addVariantVideo = (variantKey: string, file: File) =>
    work("Video upload ho rahi hai...", async () => {
      if (file.size > 50 * 1024 * 1024) throw new Error("Video 50 MB se chhoti rakhiye.");
      setVariant(variantKey, { video: await uploadBlob(file) });
    });

  function removePhoto(key: string) {
    setPhotos((p) => p.filter((x) => x.key !== key));
    setData((d) => ({
      ...d,
      images: d.images.filter((x) => x !== key),
      variants: d.variants.map((v) => ({ ...v, images: v.images.filter((x) => x !== key) })),
    }));
  }

  function makeFirst(key: string) {
    set({ images: [key, ...data.images.filter((x) => x !== key)] });
  }

  // Ek store ke liye AI. fillDetails true ho to common fields bhi bharo.
  async function generate(site: Site, image: string, avoid: string[], fillDetails: boolean) {
    const res = await fetchAgain("/api/generate-listing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        image,
        notes,
        brand: site.name,
        focusKeyword: content(site.id).focus_keyword,
        categories: (storeCats(site.id).length ? storeCats(site.id) : categories).map((c) => c.name),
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
    // AI ne is store ki list me se jo category chuni, wahi store tab me lagao (pehle se chuni ho to na badlo)
    const picked = storeCats(site.id).find((c) => c.name.toLowerCase() === text(out.category).toLowerCase());
    setSite(site.id, {
      title,
      // URL ek baar ban gaya to wahi rahe, sirf haath se badalne par badle
      slug: content(site.id).slug || slugify(title),
      description: text(out.description),
      meta_title: text(out.meta_title),
      meta_description: text(out.meta_description),
      ...(!content(site.id).focus_keyword.trim() && text(out.focus_keyword) ? { focus_keyword: text(out.focus_keyword) } : {}),
      ...(picked && !content(site.id).store_category_id ? { store_category_id: picked.id } : {}),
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
          name: initial.id ? d.name : title || d.name,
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
      const original = await fetch(first.url, { cache: "no-store" })
        .then((r) => {
          if (!r.ok) throw new Error();
          return r.blob();
        })
        .catch(() => {
          throw new Error("Saved photo storage (R2) se load nahi hui. R2 bucket ki CORS setting check kijiye.");
        });
      const image = await toDataUrl(await shrink(original, 768, "image/jpeg", 0.75));
      const used = sites.filter((s) => !targets.includes(s)).map((s) => content(s.id).title).filter(Boolean);
      for (const [i, target] of targets.entries()) {
        setBusy(`AI ${target.name} ke liye likh raha hai (${i + 1}/${targets.length}, 2-3 minute tak lag sakte hain)...`);
        used.push(await generate(target, image, used, !only && i === 0));
      }
    });

  // Har store ka upload status
  type StoreState = { siteId: string; state: "done" | "error" | "none" | "unsure"; message: string; at: string | null };
  const [storeState, setStoreState] = useState<StoreState[]>([]);
  const [checked, setChecked] = useState(0);
  useEffect(() => {
    if (!data.id) return;
    fetch(`/api/sync-product?productId=${data.id}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((out) => setStoreState(out.stores ?? []))
      .catch(() => {});
  }, [data.id, checked]);

  // Ek store me upload. Error ho to uska message, warna khali.
  async function syncOne(productId: string, s: Site, force = false): Promise<string> {
    try {
      // Bada product kai hisso me jata hai: "partial" aaye to wahin se dobara
      let out: { status: string; message?: string } = { status: "partial" };
      for (let part = 1; part <= 6 && out.status === "partial"; part++) {
        if (part > 1) setBusy(`${s.name} me bhej raha hai, hissa ${part}...`);
        const res = await fetch("/api/sync-product", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ productId, siteId: s.id, force }),
        });
        out = await res.json().catch(() => ({ status: "failed", message: `server ne jawab nahi diya (${res.status}), time out ho sakta hai.` }));
      }
      return out.status === "failed" || out.status === "partial" ? `${s.name}: ${out.message}` : "";
    } catch {
      return `${s.name}: internet ya server error.`;
    }
  }

  // Master me save hone ke baad har store ko ek-ek request. Jisme badlav nahi, wo server khud skip karta hai.
  async function syncToStores(productId: string): Promise<string[]> {
    const failures: string[] = [];
    for (const [i, s] of sites.entries()) {
      setBusy(`${s.name} me bhej raha hai (${i + 1}/${sites.length}, photo ho to kuch der lagti hai)...`);
      const failure = await syncOne(productId, s);
      if (failure) failures.push(failure);
      setChecked((n) => n + 1);
    }
    return failures;
  }

  // Sirf ek store. Pehle se pahuncha ho to "Dobara bhejo" zabardasti bhejta hai.
  const uploadOne = (s: Site, force: boolean) =>
    work(`${s.name} me bhej raha hai...`, async () => {
      const failure = await syncOne(data.id!, s, force);
      setChecked((n) => n + 1);
      if (failure) throw new Error(failure);
    });

  const saveOnly = () =>
    work("Master me save ho raha hai...", async () => {
      const result = await saveProduct(data);
      if (result.error || !result.id) throw new Error(result.error ?? "Save nahi hua.");
      setData((d) => ({ ...d, id: result.id }));
      router.push(`/admin/products/${result.id}`);
      router.refresh();
    });

  async function run(label: string, action: () => Promise<{ error?: string; id?: string }>, sync = false) {
    setError("");
    setBusy(label);
    try {
      const result = await action();
      if (result.error) setError(result.error);
      else {
        if (sync && result.id) {
          const failures = await syncToStores(result.id);
          if (failures.length) {
            // Form wahin rakho (id ke saath), taaki Save dobara dabane se sync phir chale
            setData((d) => ({ ...d, id: result.id }));
            setError(`Master me save ho gaya, par ye store me nahi pahuncha. Theek karke dobara Save dabaiye:\n${failures.join("\n")}`);
            setBusy("");
            return;
          }
        }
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

  const buy = Number(data.buy_price);
  const sizes = data.sizes.split(",").map((x) => x.trim()).filter(Boolean);
  const toggleSize = (size: string) =>
    set({ sizes: (sizes.includes(size) ? sizes.filter((x) => x !== size) : [...sizes, size]).join(", ") });

  const newVariant = (): VariantData => ({ key: crypto.randomUUID(), color: "", color_hex: "", images: [], stock: {} });
  const setVariant = (key: string, patch: Partial<VariantData>) =>
    setData((d) => ({ ...d, variants: d.variants.map((v) => (v.key === key ? { ...v, ...patch } : v)) }));
  const variantStock = (v: VariantData) => sizes.reduce((sum, z) => sum + (Number(v.stock[z]) || 0), 0);
  const totalVariantStock = data.variants.reduce((sum, v) => sum + variantStock(v), 0);
  const toggleVariants = (on: boolean) =>
    setData((d) => {
      if (!on || d.variants.length) return { ...d, use_variants: on };
      // Pehle se bhara hua product hi pehla color ban jata hai: uski photo, color naam aur stock ke saath
      const color = d.colors.split(",")[0].trim();
      const sizeList = d.sizes.split(",").map((x) => x.trim()).filter(Boolean);
      const first: VariantData = {
        ...newVariant(),
        color,
        color_hex: findPresetByName(color)?.hex.toLowerCase() ?? "",
        images: [...d.images],
        stock: sizeList.length === 1 ? { [sizeList[0]]: d.stock_quantity } : {},
      };
      return { ...d, use_variants: on, variants: [first] };
    });

  const status = (
    <div role="status" className="space-y-2">
      {busy && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{busy}</p>}
      {error && <p className="whitespace-pre-line break-words rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    </div>
  );

  const site = sites.find((s) => s.id === tab);
  const c = content(tab);

  const makeSku = () =>
    set({
      sku: `${data.name.replace(/[^a-z0-9]/gi, "").slice(0, 6).toUpperCase() || "PRD"}-${Math.floor(1000 + Math.random() * 9000)}`,
    });

  return (
    <form onSubmit={(e) => { e.preventDefault(); run("Save ho raha hai...", () => saveProduct(data), true); }}
      className="card grid w-full gap-4 p-4 sm:p-6" data-wide>
      <h2 className="font-serif text-xl font-semibold text-primary">{data.id ? "Edit Product" : "Add New Product"}</h2>
      <p className={hint}>
        {data.id ? "Update the details of this product." : "Fill in the details to add a new product to the catalog."}
      </p>

      {/* AI listing generator */}
      <div className="grid gap-2 rounded-lg border border-dashed border-primary/40 bg-primary/5 p-3">
        <p className="flex items-center gap-1.5 text-sm font-medium text-primary">
          <Sparkles className="h-3.5 w-3.5" /> AI listing generator
        </p>
        <div className="flex flex-wrap gap-2">
          {sites.map((s) => (
            <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium">
              <input type="checkbox" className="h-4 w-4 accent-[hsl(345_60%_28%)]" checked={content(s.id).enabled}
                onChange={(e) => { setSite(s.id, { enabled: e.target.checked }); setTab(s.id); }} />
              {s.name}
            </label>
          ))}
        </div>
        <textarea className="input" rows={2} aria-label="AI notes" value={notes} onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional notes to guide the AI, e.g. 'maroon Banarasi silk saree with gold zari border, bridal'" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={`${hint} max-w-md`}>
            Fills title, description, fabric, origin and occasion tags for every ticked store. The first photo is used
            as a visual reference. Review everything before saving.
          </p>
          <button type="button" className="inline-flex h-9 items-center gap-2 rounded-md border border-primary/40 bg-background px-3 text-sm font-medium text-primary hover:bg-accent disabled:opacity-50"
            disabled={!!busy} onClick={() => writeWithAi()}>
            <Sparkles className="h-4 w-4" /> Generate with AI
          </button>
        </div>
        {status}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name *">
          {input("name")}
          {initial.id && data.name !== initial.name && (
            <p className={hint}>Store ke title abhi purane hain. Naye banane ke liye &quot;Generate with AI&quot; dabaiye, phir Save + Upload.</p>
          )}
        </Field>
        <Field label="SKU code">
          <div className="flex gap-1.5">
            {input("sku", { placeholder: "auto-generated on save" })}
            <button type="button" title="Auto-generate SKU" onClick={makeSku}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border bg-background hover:bg-accent">
              <Wand2 className="h-4 w-4" />
            </button>
          </div>
        </Field>
      </div>

      {/* Har store ki apni category, price aur MRP */}
      <div className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-medium">Store-wise category, keyword, price &amp; MRP</p>
            <p className={hint}>Upar AI box me store tick kijiye, phir har store ki category (khud ya AI se), price aur MRP bhariye.</p>
          </div>
          <button type="button" disabled={!!busy} onClick={pickAllCategoriesWithAi}
            className="inline-flex h-9 items-center gap-2 rounded-md border border-primary/40 bg-background px-3 text-sm font-medium text-primary hover:bg-accent disabled:opacity-50">
            <Wand2 className="h-4 w-4" /> AI se sabhi category chuno
          </button>
        </div>
        {sites.map((s) => {
          const sc = content(s.id);
          const cats = storeCats(s.id);
          const off = !sc.enabled;
          return (
            <div key={s.id} className={`grid gap-3 rounded-md border border-border/60 p-3 ${off ? "opacity-50" : ""}`}>
              <p className="text-sm font-semibold">{s.name} {off && <span className="font-normal text-muted-foreground">(tick nahi kiya)</span>}</p>
              <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
                <Field label="Category *">
                  {cats.length ? (
                    <div className="flex gap-2">
                      <select className="input min-w-0 flex-1" disabled={off} value={sc.store_category_id}
                        onChange={(e) => setSite(s.id, { store_category_id: e.target.value })}>
                        <option value="">Category chuniye</option>
                        {cats.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.slug})</option>)}
                      </select>
                      <button type="button" title="AI se category chuno" disabled={!!busy || off} onClick={() => pickCategoryWithAi(s.id)}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-primary/40 bg-background text-primary hover:bg-accent disabled:opacity-50">
                        <Wand2 className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <p className={hint}>Categories abhi Master me nahi aayi. Categories page par “Stores se sync karo” dabaiye.</p>
                  )}
                </Field>
                <Field label="Price (₹) *">
                  <input className="input" inputMode="decimal" disabled={off} value={sc.price}
                    onChange={(e) => setSite(s.id, { price: e.target.value })} />
                </Field>
                <Field label="MRP (₹, optional)">
                  <input className="input" inputMode="decimal" disabled={off} value={sc.mrp}
                    onChange={(e) => setSite(s.id, { mrp: e.target.value })} />
                </Field>
              </div>
              <Field label="Focus keyword (title, meta aur description me aayega)">
                <input className="input" disabled={off} value={sc.focus_keyword} placeholder="e.g. banarasi silk saree (khali ho to AI suggest karega)"
                  onChange={(e) => setSite(s.id, { focus_keyword: e.target.value })} />
              </Field>
            </div>
          );
        })}
      </div>

      <div className={panel}>
        <p className="text-xs font-medium text-muted-foreground">Admin only: never shown on any store</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Vendor">
            <select className="input" value={data.vendor_id} onChange={(e) => set({ vendor_id: e.target.value })}>
              <option value="">In-house (no vendor)</option>
              {vendors.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
          <Field label="Product source">
            <select className="input" value={data.product_source_id} onChange={(e) => set({ product_source_id: e.target.value })}>
              <option value="">No source</option>
              {sources.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
          <Field label="Buy price (₹)">{input("buy_price", { inputMode: "decimal" })}</Field>
        </div>
        {data.buy_price && Number.isFinite(buy) && sites.filter((s) => content(s.id).enabled && Number(content(s.id).price) > 0).map((s) => {
          const margin = Number(content(s.id).price) - buy;
          return (
            <p key={s.id} className={`text-sm font-semibold ${margin < 0 ? "text-destructive" : "text-green-700"}`}>
              {s.name}: Margin ₹{margin.toLocaleString("en-IN")} (before shipping and payment charges)
            </p>
          );
        })}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Fabric">{input("fabric", { placeholder: "e.g. Pure Silk" })}</Field>
        <Field label="Origin">{input("origin", { placeholder: "e.g. Varanasi, UP" })}</Field>
      </div>

      <Field label="Description *">
        <textarea rows={8} className="input" placeholder="Describe the product..." value={data.description}
          onChange={(e) => set({ description: e.target.value })} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={data.use_variants ? "Colors (variants se automatic)" : "Colors (comma-separated)"}>
          {data.use_variants
            ? <input className="input" readOnly value={data.variants.map((v) => v.color.trim()).filter(Boolean).join(", ")} />
            : input("colors", { placeholder: "Maroon, Gold" })}
        </Field>
        <div className="grid gap-1.5">
          <p className="text-sm font-medium leading-none">Sizes</p>
          <div className="flex flex-wrap gap-2">
            {SIZES.map((size) => (
              <button key={size} type="button" aria-pressed={sizes.includes(size)} onClick={() => toggleSize(size)}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  sizes.includes(size) ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:border-primary/50"
                }`}>
                {size}
              </button>
            ))}
          </div>
          <p className={hint}>Pick every size this product comes in.</p>
        </div>
      </div>

      <Field label="Occasion tags (comma-separated)">
        {input("occasion", { placeholder: "Wedding, Festive, Party, Casual, Office Wear" })}
      </Field>

      <div className={panel}>
        <p className="text-xs font-medium text-muted-foreground">Google Merchant Center &mdash; required for every apparel listing</p>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Gender *">
            <select className="input" value={data.gender} onChange={(e) => set({ gender: e.target.value })}>
              <option value="female">Female</option><option value="male">Male</option><option value="unisex">Unisex</option>
            </select>
          </Field>
          <Field label="Age group *">
            <select className="input" value={data.age_group} onChange={(e) => set({ age_group: e.target.value })}>
              <option value="adult">Adult</option><option value="kids">Kids</option><option value="toddler">Toddler</option>
              <option value="infant">Infant</option><option value="newborn">Newborn</option>
            </select>
          </Field>
          <Field label="Material">{input("material", { placeholder: "e.g. Silk" })}</Field>
          <Field label="Pattern">{input("pattern", { placeholder: "e.g. Zari Border" })}</Field>
        </div>
      </div>

      <div className={panel}>
        <div>
          <p className="text-sm font-medium">Product Highlights (shown on the product page)</p>
          <p className={hint}>&quot;Generate with AI&quot; fills these automatically. Blank fields just won&apos;t show on the stores.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {HIGHLIGHT_KEYS.filter((k) => k !== "brand").map((k) => (
            <Field key={k} label={k.replaceAll("_", " ").replace(/^\w/, (ch) => ch.toUpperCase())}>
              <input className="input" placeholder={`e.g. ${HIGHLIGHT_HINTS[k]}`} value={data.highlights[k] ?? ""}
                onChange={(e) => set({ highlights: { ...data.highlights, [k]: e.target.value } })} />
            </Field>
          ))}
        </div>
      </div>

      {/* Images */}
      <div className="grid gap-1.5">
        <p className="text-sm font-medium leading-none">Images</p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-border bg-muted/40 px-4 py-2 text-sm hover:border-primary/50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            <span>{busy ? "Please wait…" : "Upload to Storage"}</span>
            <input type="file" accept="image/*" multiple className="hidden" disabled={!!busy}
              onChange={(e) => { if (e.target.files?.length) addPhotos(Array.from(e.target.files)); e.target.value = ""; }} />
          </label>
          <span className={hint}>Or import from any public image URL below.</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input className="input max-w-md" aria-label="Photo link" placeholder="Paste any public image URL"
            value={link} onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); importPhoto(); } }} />
          <button type="button" disabled={!!busy || !link.trim()} onClick={importPhoto}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-sm font-medium hover:bg-accent disabled:opacity-50">
            <Link2 className="h-4 w-4" /> Import from URL
          </button>
        </div>
        <div className="flex flex-wrap gap-3">
          {data.images.map((key, i) => (
            <div key={key} className="w-20">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photos.find((p) => p.key === key)?.url} alt="" crossOrigin="anonymous"
                className="h-24 w-20 rounded-md border border-border bg-muted object-cover" />
              <div className="mt-1 flex justify-between text-[11px]">
                {i === 0 ? <span className="text-muted-foreground">Main</span> : (
                  <button type="button" onClick={() => makeFirst(key)} className="py-0.5 text-primary">Main</button>
                )}
                <button type="button" onClick={() => removePhoto(key)} className="py-0.5 text-destructive">Remove</button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Color variants */}
        <div className={panel}>
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="h-4 w-4 accent-[hsl(345_60%_28%)]" checked={data.use_variants}
              disabled={initial.variants.length > 0} onChange={(e) => toggleVariants(e.target.checked)} />
            Color-wise photo aur stock chahiye (color variants)
          </label>
          <p className={hint}>
            Har color ka alag page, apni photos aur har size ka stock. Pehle upar photos upload kijiye aur sizes chuniye.
            Purane product me bhi color jod sakte hain: color jodkar Save dabaiye.
          </p>
          {data.use_variants && (
            <div className="grid gap-3">
              {data.variants.map((v, n) => (
                <button key={v.key} type="button" onClick={() => setEditing(v.key)}
                  className="flex items-center gap-3 rounded-md border border-border/60 p-3 text-left text-sm hover:bg-accent">
                  <span className="h-6 w-6 shrink-0 rounded-full border" style={{ backgroundColor: v.color_hex || "#ccc" }} />
                  <span className="min-w-0 flex-1 font-medium">{v.color || `Color ${n + 1}`}</span>
                  <span className="flex flex-wrap justify-end gap-1">
                    {v.images.map((key) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={key} src={photos.find((p) => p.key === key)?.url} alt="" className="h-12 w-10 rounded border border-border object-cover" />
                    ))}
                  </span>
                  <span className="text-xs text-muted-foreground">{v.images.length} photo · {variantStock(v)} stock{v.video ? " · video" : ""}</span>
                  <span className="text-xs font-medium text-primary">Edit</span>
                </button>
              ))}
              <button type="button" onClick={() => { const v = newVariant(); setData((d) => ({ ...d, variants: [...d.variants, v] })); setEditing(v.key); }}
                className="inline-flex h-9 w-fit items-center gap-1.5 rounded-md border border-input bg-background px-3 text-sm font-medium hover:bg-accent">
                <Plus className="h-4 w-4" /> Add colour variant
              </button>
              {data.variants.filter((v) => v.key === editing).map((v) => (
                <ColourVariantModal key={v.key} variant={v} sizes={sizes} images={data.images}
                  stores={sites.filter((st) => data.sites[st.id]?.enabled).map((st) => ({
                    id: st.id, name: st.name, title: content(st.id).title || data.name,
                    category: storeCats(st.id).find((c) => c.id === content(st.id).store_category_id)?.name ?? null,
                  }))} photos={photos} busy={busy}
                  product={{ name: data.name, fabric: data.fabric, category: categories.find((c) => c.id === data.category_id)?.name ?? null, occasion: data.occasion, sku: data.sku }}
                  onChange={(patch) => setVariant(v.key, patch)} onPhotos={(files) => addVariantPhotos(v.key, files)}
                  onVideo={(file) => addVariantVideo(v.key, file)} onClose={() => setEditing("")}
                  onRemove={() => { setData((d) => ({ ...d, variants: d.variants.filter((x) => x.key !== v.key) })); setEditing(""); }} />
              ))}
            </div>
          )}
        </div>

      {/* Video */}
      <div className="grid gap-2">
        <p className="text-sm font-medium leading-none">Product Video (optional)</p>
        {video && <video src={video} controls className="max-h-64 rounded-md" />}
        <label className="flex w-fit cursor-pointer items-center gap-2 rounded-md border border-dashed border-border bg-muted/40 px-4 py-2 text-sm font-medium hover:border-primary/50">
          <Upload className="h-4 w-4" /> {data.video_url ? "Video badlein" : "Upload Video to Storage"}
          <input type="file" accept="video/mp4,video/webm" className="sr-only" disabled={!!busy}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) addVideo(f); e.target.value = ""; }} />
        </label>
        <p className={hint}>Short fabric/drape video. Product page par photos se pehle pehli slide me dikhti hai.</p>
        {data.video_url.startsWith("videos/") ? (
          <button type="button" className="w-fit text-sm text-destructive" onClick={() => { setVideo(""); set({ video_url: "" }); }}>
            Remove video
          </button>
        ) : (
          <input className="input" aria-label="Video link" placeholder="Or paste an https://... .mp4 link" value={data.video_url}
            onChange={(e) => { setVideo(e.target.value); set({ video_url: e.target.value }); }} />
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={data.use_variants ? "Stock quantity (colors ka jod)" : "Stock quantity *"}>
          {data.use_variants
            ? <input className="input" readOnly value={totalVariantStock} />
            : input("stock_quantity", { inputMode: "numeric" })}
        </Field>
        <Field label="Low stock alert at">{input("low_stock_threshold", { inputMode: "numeric" })}</Field>
        <Field label="Weight (gram)">{input("weight_grams", { inputMode: "numeric" })}</Field>
      </div>

      <div className="flex flex-wrap gap-5">
        {([["featured", "Featured"], ["in_stock", "In stock"]] as const).map(([key, label]) => (
          <label key={key} className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-[hsl(345_60%_28%)]" checked={data[key]}
              onChange={(e) => set({ [key]: e.target.checked })} />
            {label}
          </label>
        ))}
      </div>

      {/* Har store ka alag SEO (Master ki khaas cheez) */}
      <div className={panel}>
        <div>
          <p className="text-sm font-medium">Store-wise SEO (each store gets its own text)</p>
          <p className={hint}>Tick a store in the AI box above, then fill or generate its title, slug and meta.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {sites.map((s) => (
            <button key={s.id} type="button" onClick={() => setTab(s.id)}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === s.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:border-primary/50"
              }`}>
              {s.name} {content(s.id).enabled ? "✓" : ""}
            </button>
          ))}
        </div>

        {site && (c.enabled ? (
          <div className="grid gap-4">
            <button type="button" disabled={!!busy} onClick={() => writeWithAi(site)}
              className="inline-flex h-9 w-fit items-center gap-2 rounded-md border border-primary/40 bg-background px-3 text-sm font-medium text-primary hover:bg-accent disabled:opacity-50">
              <Sparkles className="h-4 w-4" /> Rewrite only {site.name}
            </button>
            <p className={hint}>Brand: <b>{site.name}</b> (automatic)</p>
            <Field label="Title *">
              <input className="input" value={c.title} onChange={(e) => setSite(tab, { title: e.target.value })}
                onBlur={() => !c.slug && setSite(tab, { slug: slugify(c.title) })} />
            </Field>
            <Field label="Slug * (page address)">
              <input className="input" value={c.slug} onChange={(e) => setSite(tab, { slug: e.target.value })} />
            </Field>
            {c.focus_keyword.trim() && (() => {
              const kw = c.focus_keyword.trim().toLowerCase();
              const has = (t: string) => t.toLowerCase().includes(kw);
              const early = c.description.toLowerCase().slice(0, 600).includes(kw);
              const rows: [string, boolean][] = [
                ["Title", has(c.title)], ["Meta title", has(c.meta_title)],
                ["Meta description", has(c.meta_description)], ["Description (shuru ke 100 shabd)", early],
              ];
              return (
                <p className={hint}>
                  Keyword &quot;{c.focus_keyword.trim()}&quot;:{" "}
                  {rows.map(([label, ok]) => <span key={label} className={`mr-3 ${ok ? "text-green-700" : "text-amber-700"}`}>{ok ? "✓" : "✗"} {label}</span>)}
                </p>
              );
            })()}
            <Field label="Description *">
              <textarea rows={6} className="input" value={c.description} onChange={(e) => setSite(tab, { description: e.target.value })} />
            </Field>
            <Field label={`Meta title (${c.meta_title.length})`}>
              <input className="input" value={c.meta_title} onChange={(e) => setSite(tab, { meta_title: e.target.value })} />
            </Field>
            <Field label={`Meta description (${c.meta_description.length})`}>
              <textarea rows={3} className="input" value={c.meta_description} onChange={(e) => setSite(tab, { meta_description: e.target.value })} />
            </Field>
            <Field label="Canonical (optional)">
              <input className="input" value={c.canonical} onChange={(e) => setSite(tab, { canonical: e.target.value })} />
            </Field>
          </div>
        ) : (
          <p className={hint}>Tick {site.name} in the AI box above to send this product there.</p>
        ))}
      </div>

      {data.id && (
        <div className={panel}>
          <p className="text-sm font-medium">Store upload status</p>
          <p className={hint}>Button aakhri saved data bhejta hai. Badlav kiya ho to pehle &quot;Sirf save&quot; dabaiye.</p>
          {sites.filter((s) => content(s.id).enabled).map((s) => {
            const st = storeState.find((x) => x.siteId === s.id);
            const done = st?.state === "done";
            const label = done ? `✓ Pahunch gaya${st?.at ? ` (${new Date(st.at).toLocaleString("en-IN")})` : ""}`
              : st?.state === "error" ? `! ${st.message}`
              : st?.state === "unsure" ? "? Poora pahuncha ya nahi, pakka nahi" : "… Abhi nahi bheja";
            return (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="min-w-0 flex-1 break-words">
                  <b>{s.name}</b>{" "}
                  <span className={done ? "text-green-700" : st?.state === "error" ? "text-red-700" : "text-amber-700"}>{label}</span>
                </span>
                <button type="button" disabled={!!busy} onClick={() => uploadOne(s, done)}
                  className="rounded-md border border-border px-3 py-1.5 text-xs font-medium disabled:opacity-40">
                  {done ? "Dobara bhejo" : "Upload"}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {status}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {data.id && (
          <button type="button" disabled={!!busy}
            className="mr-auto inline-flex h-10 items-center rounded-md px-3 text-sm font-medium text-destructive hover:bg-accent"
            onClick={() => { if (confirm("Ye product delete karein?")) run("Delete ho raha hai...", () => deleteProduct(data.id!)); }}>
            Delete
          </button>
        )}
        <Link href="/admin/products"
          className="inline-flex h-10 items-center rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-accent">
          Cancel
        </Link>
        <button type="button" disabled={!!busy} onClick={saveOnly}
          className="rounded-md border border-border px-4 py-2 text-sm font-medium disabled:opacity-40">Sirf save (upload baad me)</button>
        <button className="btn" disabled={!!busy}>{data.id ? "Save + Upload" : "Add + Upload"}</button>
      </div>
    </form>
  );
}
