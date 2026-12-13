// Browser side: kaunsa order kis store ka hai, aur us store ki API kahan hai.
export type StoreInfo = { id: string; name: string; domain: string };

const stores = new Map<string, StoreInfo>();
const orderSite = new Map<string, string>();

export function rememberOrder(orderId: string, store: StoreInfo) {
  stores.set(store.id, store);
  orderSite.set(orderId, store.id);
}

export function siteOf(orderId: string) {
  return orderSite.get(orderId) ?? "";
}

export function storeOf(orderId: string): StoreInfo {
  return stores.get(siteOf(orderId)) ?? { id: "", name: "", domain: "" };
}

// Master ka proxy: /api/store/<store>/<store ki api>
export function storeApi(orderId: string, path: string) {
  return `/api/store/${siteOf(orderId) || "unknown"}${path}`;
}
