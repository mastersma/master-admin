import { adminCookie, adminSecret, fetchStore, storeBaseUrl } from "@/lib/store-server";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 30;

// Teeno stores ke notifications ek jagah. Sirf padhta hai (GET), store me kuch badalta nahi.
// Ek store fail ho to baaki ke notifications phir bhi aate hain.
type StoreNotification = {
  id: string;
  type: string;
  title: string;
  message: string;
  section: string;
  ref?: string;
  created_at: string;
};

export async function GET() {
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) return Response.json({ error: "Login dobara kijiye." }, { status: 401 });

  const { data: sites, error } = await supabase.from("sites").select("id, name, domain").order("name");
  if (error) return Response.json({ error: error.message }, { status: 500 });

  const problems: string[] = [];
  const lists = await Promise.all(
    (sites ?? []).map(async (site) => {
      const secret = adminSecret(site.id);
      if (!secret) {
        problems.push(`${site.name}: abhi connect nahi hai`);
        return [];
      }
      const base = storeBaseUrl(site.id, String(site.domain));
      if (!base.startsWith("https://")) {
        problems.push(`${site.name}: store ka address https:// se shuru hona chahiye`);
        return [];
      }
      try {
        const res = await fetchStore(`${base}/api/admin/notifications`, {
          method: "GET",
          headers: { Cookie: adminCookie(secret) },
          cache: "no-store",
          signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) {
          problems.push(`${site.name}: notifications load nahi hue (${res.status})`);
          return [];
        }
        const body = await res.json().catch(() => null);
        if (!Array.isArray(body?.notifications)) {
          problems.push(`${site.name}: jawab samajh nahi aaya`);
          return [];
        }
        const domain = String(site.domain).replace(/\/+$/, "");
        return (body.notifications as StoreNotification[]).map((n) => ({
          ...n,
          key: `${site.id}:${n.id}`,
          siteId: site.id,
          siteName: site.name,
          domain,
        }));
      } catch {
        problems.push(`${site.name}: website se jawab nahi mila`);
        return [];
      }
    })
  );

  const notifications = lists
    .flat()
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, 80);

  return Response.json(
    { notifications, problems },
    { headers: { "Cache-Control": "no-store" } }
  );
}
