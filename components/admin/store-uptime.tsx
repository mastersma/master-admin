import type { requireAdmin } from "@/lib/auth";

// Websites chalu hain ya band, aur kab kitni der band rahi. Data supabase/store_uptime.sql se aata hai.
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
    supabase.from("store_outages").select("id, site_id, status_code, down_since, up_at").order("down_since", { ascending: false }).limit(10),
  ]);
  const box = "mb-6 rounded-xl border border-border/60 bg-card p-4 text-sm";
  if (status.error || outages.error) {
    return <p className={box}>Website uptime chalu karne ke liye Master Supabase me <b>supabase/store_uptime.sql</b> ek baar chalayein.</p>;
  }
  const name = (id: string) => sites.find((s) => s.id === id)?.name ?? id;

  return (
    <section className={box}>
      <h2 className="font-semibold">Website chalu / band</h2>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
        {sites.map((s) => {
          const row = status.data.find((r) => r.site_id === s.id);
          return (
            <span key={s.id} className={!row ? "text-muted-foreground" : row.is_up ? "text-green-700" : "font-semibold text-red-600"}>
              {s.name}: {!row ? "abhi check nahi hua" : `${row.is_up ? "chalu" : `band (${row.status_code ?? "jawab nahi"})`} · ${when(row.checked_at)}`}
            </span>
          );
        })}
      </div>
      {outages.data.length > 0 && (
        <details className="mt-3 text-xs text-muted-foreground">
          <summary className="cursor-pointer select-none">Band hone ki history ({outages.data.length})</summary>
          <ul className="mt-2 grid gap-1">
            {outages.data.map((o) => (
              <li key={o.id}>
                <b className="text-foreground">{name(o.site_id)}</b> · {when(o.down_since)} se {o.up_at ? `${when(o.up_at)} tak` : "abhi tak"} ·{" "}
                {duration(o.down_since, o.up_at)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
