// RTO parcel ka haal courier ke scan se.
// 'arrived' = courier ke hisaab se seller ko de diya, 'returning' = abhi raaste me.
type Scan = { status?: string; instructions?: string; dateTime?: string };
type Parcel = { currentStatus?: string; scans?: Scan[] };

const clean = (s?: string) => String(s ?? '').trim().toLowerCase();

export function rtoState(p: Parcel): 'arrived' | 'returning' | null {
  const current = clean(p.currentStatus);
  if (!/\brto\b|^returned?\b/.test(current)) return null;
  const scans = [...(p.scans ?? [])].sort((a, b) => (Date.parse(b.dateTime ?? '') || 0) - (Date.parse(a.dateTime ?? '') || 0));
  const text = [current, clean(scans[0]?.status), clean(scans[0]?.instructions)].join(' | ');
  if (/rto[ -]*delivered|returned to (origin|seller|shipper)|delivered to (origin|seller|shipper)/.test(text)) return 'arrived';
  // Delhivery: "Dispatched" (delivery ke liye nikla) ke turant baad "RTO" = seller ko de diya
  const afterDispatch = clean(scans[0]?.status) === 'rto' && clean(scans[1]?.status) === 'dispatched';
  return current === 'rto' && afterDispatch ? 'arrived' : 'returning';
}
