'use client';

// Label ka design, logo aur courier naam. Pasand isi browser me yaad rehti hai.
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

type Saved = { template: string; showCourier: boolean; logos: Record<string, string> };
const KEY = 'label-settings';
const START: Saved = { template: 'fixed', showCourier: true, logos: {} };

export function useLabelSettings() {
  const [value, setValue] = useState<Saved>(START);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (saved) setValue({ ...START, ...saved });
    } catch {
      /* purani setting na padhi jaye to default */
    }
  }, []);
  const update = (patch: Partial<Saved>) =>
    setValue((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        toast.error('Setting save nahi hui, chhota logo lagaiye');
      }
      return next;
    });
  return { ...value, update };
}

// Logo ko chhota aur pure black & white PNG banata hai, taaki thermal par saaf chhape
async function toPrintLogo(file: File): Promise<string> {
  const image = await createImageBitmap(file);
  const k = Math.min(1, 700 / image.width, 300 / image.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * k));
  canvas.height = Math.max(1, Math.round(image.height * k));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = pixels.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] < 200 ? 0 : 255;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas.toDataURL('image/png');
}

const box = 'rounded border bg-background px-2 py-1.5 text-xs text-foreground';

export function LabelSettingsControls({ stores, settings }: { stores: { id: string; name: string }[]; settings: ReturnType<typeof useLabelSettings> }) {
  const { template, showCourier, logos, update } = settings;

  const pick = async (id: string, file?: File) => {
    if (!file) return;
    try {
      update({ logos: { ...logos, [id]: await toPrintLogo(file) } });
      toast.success('Logo lag gaya');
    } catch {
      toast.error('Ye photo nahi khuli, PNG ya JPG chuniye');
    }
  };

  return (
    <>
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        Design
        <select value={template} onChange={(e) => update({ template: e.target.value })} className={box}>
          <option value="fixed">Delhivery (saaf)</option>
          <option value="royal">Royal</option>
          <option value="band">Side Band</option>
          <option value="minimal">Minimal</option>
          <option value="original">Delhivery Original</option>
        </select>
      </label>
      {template !== 'original' && (
        <>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <input type="checkbox" checked={showCourier} onChange={(e) => update({ showCourier: e.target.checked })} />
            Courier ka naam
          </label>
          <details className="relative text-xs">
            <summary className={`${box} cursor-pointer list-none`}>Logo badlo</summary>
            <div className="absolute right-0 z-20 mt-1 w-72 space-y-3 rounded-lg border bg-background p-3 shadow-lg">
              {stores.map((s) => (
                <div key={s.id} className="space-y-1">
                  <p className="font-medium">{s.name}</p>
                  {logos[s.id] ? (
                    <div className="flex items-center justify-between gap-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={logos[s.id]} alt={s.name} className="max-h-10 max-w-40 border" />
                      <button type="button" className="underline" onClick={() => update({ logos: Object.fromEntries(Object.entries(logos).filter(([k]) => k !== s.id)) })}>
                        Hatao (auto)
                      </button>
                    </div>
                  ) : (
                    <input type="file" accept="image/*" onChange={(e) => pick(s.id, e.target.files?.[0])} className="w-full" />
                  )}
                </div>
              ))}
            </div>
          </details>
        </>
      )}
    </>
  );
}
