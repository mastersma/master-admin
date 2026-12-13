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

// Store ke lib/admin-auth.ts jaisa token, sirf 2 minute ke liye
export function adminCookie(secret: string) {
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({ iat: now, exp: now + 120 })).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("hex");
  return `admin_session=${payload}.${signature}`;
}
