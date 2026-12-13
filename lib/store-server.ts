// Sirf server par. Store ke admin panel ki API ko call karta hai, taaki shipment,
// email, refund ka poora logic store me hi chale.
import { createHmac } from "crypto";
import { STORE_ENV_PREFIX } from "@/lib/orders";

export function adminSecretName(siteId: string) {
  return `${STORE_ENV_PREFIX[siteId] ?? siteId.toUpperCase()}_ADMIN_SECRET`;
}

export function adminSecret(siteId: string) {
  return STORE_ENV_PREFIX[siteId] ? process.env[adminSecretName(siteId)] : undefined;
}

// Optional: store ka *.vercel.app address, jab domain ke aage ka Cloudflare
// server-se-server request rok de. Customer links phir bhi domain wale hi rahte hain.
export function storeApiUrlName(siteId: string) {
  return `${STORE_ENV_PREFIX[siteId] ?? siteId.toUpperCase()}_API_URL`;
}

export function storeBaseUrl(siteId: string, domain: string) {
  return (process.env[storeApiUrlName(siteId)]?.trim() || domain).replace(/\/+$/, "");
}

// SutiSaree aur Mishaboutique me trailingSlash on hai, wo /orders ko /orders/ par
// bhejte hain. Sirf usi address par, sirf "/" jodne wala redirect follow hota hai,
// taaki login cookie kahin aur na jaye.
export async function fetchStore(url: string, init: RequestInit) {
  const res = await fetch(url, { ...init, redirect: "manual" });
  const location = res.headers.get("location");
  if ((res.status !== 307 && res.status !== 308) || !location) return res;
  const from = new URL(url);
  const to = new URL(location, from);
  if (to.origin !== from.origin || to.pathname !== `${from.pathname}/`) return res;
  return fetch(to, { ...init, redirect: "manual" });
}

// Kuch stores photo ka aadha address save karte hain (/wp-content/..., /media/...).
// Master me wo tabhi khulegi jab aage us store ka domain lage.
export function withStoreImages(value: unknown, domain: string): unknown {
  if (typeof value === "string") {
    return /^\/(wp-content|media)\//.test(value) ? domain.replace(/\/+$/, "") + value : value;
  }
  if (Array.isArray(value)) return value.map((v) => withStoreImages(v, domain));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withStoreImages(v, domain)]));
  }
  return value;
}

// Store ke lib/admin-auth.ts jaisa token, sirf 2 minute ke liye
export function adminCookie(secret: string) {
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({ iat: now, exp: now + 120 })).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("hex");
  return `admin_session=${payload}.${signature}`;
}
