import type { requireAdmin } from "@/lib/auth";

// Koi website band ho tabhi dikhta hai. Data supabase/store_uptime.sql se aata hai.
type Supabase = Awaited<ReturnType<typeof requireAdmin>>;

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function duration(from: string, to: string | null) {
  const mins = Math.max(0, Math.round(((to ? Date.parse(to) : Date.now()) - Date.parse(from)) / 60_000));
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  return [d && `${d} din`, h && `${h} ghante`, `${mins % 60} min`].filter(Boolean).join(" ");
}

export default async function StoreUptime({ supabase, sites }: { supabase: Supabase; sites: { id: string; name: string }[] }) {
  const [status, outages] = await Promise.all([
    supabase.from("store_uptime_status").select("site_id, checked_at, is_up, status_code"),
    supabase.from("store_outages").select("site_id, down_since, up_at").is("up_at", null),
  ]);
  const box = "mb-6 rounded-xl border border-border/60 bg-card p-4 text-sm";
  if (status.error || outages.error) {
    return <p className={box}>Website uptime chalu karne ke liye Master Supabase me <b>supabase/store_uptime.sql</b> ek baar chalayein.</p>;
  }
  // Sirf band websites dikhti hain. Sab chalu ho to pura box hat jata hai.
  const down = sites.flatMap((s) => {
    const row = status.data.find((r) => r.site_id === s.id);
    return row && !row.is_up ? [{ ...s, row, outage: outages.data.find((o) => o.site_id === s.id && !o.up_at) }] : [];
  });
  if (down.length === 0) return null;

  return (
    <section className={box}>
      <h2 className="font-semibold">Website band hai</h2>
      <ul className="mt-2 grid gap-1">
        {down.map(({ id, name, row, outage }) => (
          <li key={id} className="text-red-600">
            <b>{name}</b>: band ({row.status_code ?? "jawab nahi"})
            {outage && ` · ${when(outage.down_since)} se · ${duration(outage.down_since, null)}`}
            <span className="text-muted-foreground"> · last check {when(row.checked_at)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
