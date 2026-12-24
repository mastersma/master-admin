"use client";

import { useState } from "react";
import { Check, Plus, Sparkles, Wand2, X } from "lucide-react";
import { COLOR_PRESETS, findPresetByName } from "@/lib/color-presets";
import { generateVariantSeoContent } from "@/lib/variant-seo-content";
import type { VariantData } from "@/lib/product-types";

// AruhiHandlooms ke "Add Colour Variant" popup jaisa
type Props = {
  variant: VariantData;
  product: { name: string; fabric: string; category: string | null; occasion: string; sku: string };
  sizes: string[];
  stores: { id: string; name: string; title: string; category: string | null }[];
  images: string[];
  photos: { key: string; url: string }[];
  busy: string;
  onChange: (patch: Partial<VariantData>) => void;
  onPhotos: (files: File[]) => void;
  onVideo: (file: File) => void;
  onRemove: () => void;
  onClose: () => void;
};

const label = "text-sm font-medium leading-none";
const outline = "inline-flex h-8 w-fit cursor-pointer items-center gap-1.5 rounded-md border border-input bg-background px-3 text-xs font-medium hover:bg-accent disabled:opacity-50";

export default function ColourVariantModal({ variant: v, product, sizes, stores, images, photos, busy, onChange, onPhotos, onVideo, onRemove, onClose }: Props) {
  const [detecting, setDetecting] = useState(false);
  const [error, setError] = useState("");

  async function detect() {
    setDetecting(true);
    setError("");
    try {
      const res = await fetch("/api/detect-variant-color", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageKey: v.images[0] }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error);
      onChange({ color: out.color, color_hex: String(out.colorHex).toLowerCase() });
    } catch (e) {
      setError((e as Error).message || "Color pehchan nahi paya.");
    } finally {
      setDetecting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3">
      <div role="dialog" aria-modal="true" aria-label="Colour variant" className="grid max-h-[85vh] w-full max-w-lg gap-4 overflow-y-auto rounded-lg border bg-card p-5 shadow-lg">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="font-serif text-lg font-semibold text-primary">Colour Variant</h3>
            <p className="text-sm text-muted-foreground">For &quot;{product.name || "this product"}&quot;</p>
          </div>
          <button type="button" aria-label="Band karein" onClick={onClose}><X className="h-4 w-4" /></button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <p className={label}>Pick a colour</p>
          <button type="button" className={outline} disabled={detecting || !v.images.length} onClick={detect}>
            <Sparkles className="h-3.5 w-3.5" /> {detecting ? "Detecting…" : "Detect from photo (AI)"}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {COLOR_PRESETS.map((c) => {
            const on = v.color.trim().toLowerCase() === c.name.toLowerCase();
            return (
              <button key={c.name} type="button" title={c.name} aria-label={c.name} style={{ backgroundColor: c.hex }}
                onClick={() => onChange({ color: c.name, color_hex: c.hex.toLowerCase() })}
                className={`flex h-7 w-7 items-center justify-center rounded-full border-2 ${on ? "border-primary ring-2 ring-primary/25" : "border-border/70"}`}>
                {on && <Check className={`h-3.5 w-3.5 ${c.hex === "#FFFFFF" ? "text-black" : "text-white"}`} />}
              </button>
            );
          })}
        </div>

        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <label className="grid gap-1.5"><span className={label}>Colour name *</span>
            <input className="input" placeholder="e.g. Maroon, or type" value={v.color}
              onChange={(e) => {
                const preset = findPresetByName(e.target.value);
                onChange({ color: e.target.value, ...(preset ? { color_hex: preset.hex.toLowerCase() } : {}) });
              }} />
          </label>
          <label className="grid gap-1.5"><span className={label}>Colour type</span>
            <input type="color" className="h-10 w-16 rounded-md border border-border bg-background p-1"
              value={/^#[0-9a-f]{6}$/i.test(v.color_hex) ? v.color_hex : "#cccccc"} onChange={(e) => onChange({ color_hex: e.target.value })} />
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5"><span className={label}>SKU code</span>
            <div className="flex gap-2">
              <input className="input min-w-0 flex-1" aria-label="SKU code" placeholder="auto-generated" value={v.sku ?? ""} onChange={(e) => onChange({ sku: e.target.value })} />
              <button type="button" title="SKU banayein" className={`${outline} h-10`}
                onClick={() => onChange({ sku: `${product.sku || "SKU" + Date.now().toString(36).slice(-5)}-${v.color.replace(/[^a-z0-9]+/gi, "").slice(0, 8)}`.toUpperCase() })}>
                <Wand2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <label className="grid gap-1.5"><span className={label}>Price override (₹, optional)</span>
            <input className="input" inputMode="decimal" placeholder="khali = base price" value={v.price ?? ""} onChange={(e) => onChange({ price: e.target.value })} />
          </label>
        </div>

        <div className="grid gap-2 rounded-md border border-dashed border-border p-3">
          <p className={label}>SEO (har store ka alag, apne aap)</p>
          {!v.color.trim() ? <p className="text-xs text-muted-foreground">Color chunte hi yahan teeno store ka text dikhega.</p> : stores.map((st) => {
            const seo = generateVariantSeoContent({
              productName: st.title, fabric: product.fabric, category: st.category ?? product.category,
              occasion: product.occasion.split(",").map((x) => x.trim()).filter(Boolean), color: v.color,
            } as Parameters<typeof generateVariantSeoContent>[0], st.id);
            return (
              <div key={st.id} className="grid gap-0.5 text-xs">
                <p className="font-semibold">{st.name}</p>
                <p className="text-primary">{seo.metaTitle}</p>
                <p className="text-muted-foreground">{seo.metaDescription}</p>
              </div>
            );
          })}
        </div>

        <div className="grid gap-2">
          <p className={label}>Images *</p>
          {v.images.length > 0 && (
            <div className="flex flex-wrap gap-3">
              {v.images.map((key) => (
                <div key={key} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photos.find((p) => p.key === key)?.url} alt="" className="h-24 w-20 rounded-md border border-border object-cover" />
                  <button type="button" aria-label="Is color se photo hatayein" disabled={!!busy}
                    onClick={() => onChange({ images: v.images.filter((x) => x !== key) })}
                    className="absolute -right-2 -top-2 rounded-full border border-border bg-background p-1 text-destructive shadow-sm">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
          {images.some((key) => !v.images.includes(key)) && (
            <details>
              <summary className="cursor-pointer text-xs text-muted-foreground">Product ki doosri photo is color me jodni hai? Yahan dabaiye</summary>
              <div className="mt-2 flex flex-wrap gap-2">
                {images.filter((key) => !v.images.includes(key)).map((key) => (
                  <button key={key} type="button" aria-label="Is color me photo jodein" className="overflow-hidden rounded-md border border-border opacity-60 hover:opacity-100"
                    onClick={() => onChange({ images: [...v.images, key] })}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photos.find((p) => p.key === key)?.url} alt="" className="h-16 w-14 object-cover" />
                  </button>
                ))}
              </div>
            </details>
          )}
          <label className={outline}><Plus className="h-3.5 w-3.5" /> Photo upload karein
            <input type="file" multiple accept="image/*" className="sr-only" disabled={!!busy}
              onChange={(e) => { const files = Array.from(e.target.files ?? []); if (files.length) onPhotos(files); e.target.value = ""; }} />
          </label>
        </div>

        <div className="grid gap-2">
          <p className={label}>Video (optional)</p>
          {v.video && <video src={v.video.startsWith("videos/") ? `/api/video/${v.video.slice(7)}` : v.video} controls className="max-h-48 rounded-md" />}
          <div className="flex gap-2">
            <label className={outline}><Plus className="h-3.5 w-3.5" /> {v.video ? "Video badlein" : "Video upload karein"}
              <input type="file" accept="video/mp4,video/webm" className="sr-only" disabled={!!busy}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) onVideo(f); e.target.value = ""; }} />
            </label>
            {v.video && <button type="button" className="text-xs text-destructive" onClick={() => onChange({ video: "" })}>Remove video</button>}
          </div>
        </div>

        <div className="grid gap-2">
          <p className={label}>Sizes aur stock *</p>
          <div className="flex flex-wrap gap-3">
            {sizes.length ? sizes.map((size) => (
              <label key={size} className="grid gap-1 text-xs font-medium">{size}
                <input className="input w-24" inputMode="numeric" placeholder="0" value={v.stock[size] ?? ""} onChange={(e) => onChange({ stock: { ...v.stock, [size]: e.target.value } })} />
              </label>
            )) : <p className="text-xs text-muted-foreground">Pehle form me sizes chuniye.</p>}
          </div>
        </div>

        {busy && <p className="text-sm text-muted-foreground">{busy}</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-between gap-2">
          <button type="button" className="text-sm text-destructive" onClick={onRemove}>Ye color hatao</button>
          <button type="button" disabled={!!busy} onClick={onClose} className="inline-flex h-10 items-center rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground disabled:opacity-50">Done</button>
        </div>
      </div>
    </div>
  );
}
