// 4x6 shipping label ke apne designs. Data Delhivery ke packing slip JSON se aata hai.
// Sab kuch pure black aur chhota text bhi bold, taaki thermal printer par saaf chhape.
import { PDFDocument, PDFFont, PDFImage, PDFPage, StandardFonts, rgb, degrees } from "pdf-lib";

export const TEMPLATES = ["fixed", "royal", "band", "minimal"] as const;
export type Template = (typeof TEMPLATES)[number];
export type Slip = Record<string, unknown>;

const W = 288, H = 432;
const BLACK = rgb(0, 0, 0), WHITE = rgb(1, 1, 1);

// ---- Code 128 ----
const P = ("212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 " +
  "221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 " +
  "231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 " +
  "314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 " +
  "111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 " +
  "114131 311141 411131 211412 211214 211232 2331112").split(" ");

export function code128(text: string): string {
  const numeric = /^\d+$/.test(text) && text.length % 2 === 0;
  const codes = numeric
    ? [105, ...(text.match(/../g) as string[]).map(Number)]
    : [104, ...Array.from(text, (ch) => {
        const v = ch.charCodeAt(0) - 32;
        if (v < 0 || v > 94) throw new Error("barcode me galat akshar");
        return v;
      })];
  const check = codes.reduce((sum, v, i) => sum + v * (i || 1), 0) % 103;
  return [...codes, check, 106].map((v) => P[v]).join("");
}

// ---- Data ----
const str = (s: Slip, ...keys: string[]) => {
  for (const k of keys) {
    const v = String(s[k] ?? "").replace(/\s+/g, " ").trim();
    if (v && v !== "null") return v;
  }
  return "";
};
const money = (n: number) => `Rs. ${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Zaruri cheez na mile to label nahi banate, galat label se parcel / paisa atak sakta hai
function read(s: Slip) {
  const need = (value: string, name: string) => {
    if (!value) throw new Error(`Delhivery data me ${name} nahi mila`);
    return value;
  };
  const payment = need(str(s, "pt", "payment_mode"), "payment type");
  const cod = /cod|cash/i.test(payment);
  const total = Number(str(s, "rs", "total_amount")) || 0;
  const collect = Number(str(s, "cod", "cod_amount")) || 0;
  if (cod && collect <= 0) throw new Error("COD amount nahi mila");
  const returnPin = str(s, "rpin");
  const returnParts = [need(str(s, "radd", "return_add"), "return address"), str(s, "rcty"), str(s, "rst"), returnPin];
  return {
    waybill: need(str(s, "wbn", "waybill"), "waybill"),
    pin: need(str(s, "pin"), "PIN"),
    sort: str(s, "sort_code"),
    name: need(str(s, "name"), "customer ka naam"),
    address: need(str(s, "address", "add"), "customer ka address"),
    city: [str(s, "destination", "destination_city"), str(s, "st", "customer_state")].filter(Boolean).join(", "),
    cod,
    amount: cod ? collect : total,
    total: total || collect,
    seller: [str(s, "snm", "seller_name"), str(s, "sadd", "seller_add")].filter(Boolean).join(", "),
    returnTo: returnParts.filter(Boolean).join(", "),
    product: str(s, "prd", "products_desc"),
    qty: str(s, "qty", "quantity"),
    hsn: str(s, "hsn_code", "hsn"),
    order: str(s, "oid", "order"),
    sellerName: str(s, "snm", "seller_name", "cl"),
    sellerAddress: str(s, "sadd", "seller_add"),
    gst: str(s, "seller_gst_tin", "client_gst_tin", "gst_tin"),
    date: str(s, "cd").replace("T", " ").replace(/\.\d+.*$/, ""),
    mode: ({ s: "Surface", e: "Express" } as Record<string, string>)[str(s, "mot").charAt(0).toLowerCase()] ?? "",
  };
}

// ---- Drawing (y upar se ginte hain) ----
type Fonts = { bold: PDFFont; serif: PDFFont; regular: PDFFont };

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const lines: string[] = [];
  let line = "";
  for (let word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= width) { line = next; continue; }
    if (line) lines.push(line);
    while (font.widthOfTextAtSize(word, size) > width) {
      let n = word.length - 1;
      while (n > 1 && font.widthOfTextAtSize(word.slice(0, n), size) > width) n -= 1;
      lines.push(word.slice(0, n));
      word = word.slice(n);
    }
    line = word;
  }
  if (line) lines.push(line);
  return lines;
}

function pen(page: PDFPage) {
  const text = (value: string, x: number, y: number, size: number, font: PDFFont, align: "l" | "c" | "r" = "l", color = BLACK) => {
    const w = font.widthOfTextAtSize(value, size);
    page.drawText(value, { x: align === "l" ? x : align === "c" ? x - w / 2 : x - w, y: H - y, size, font, color });
  };
  // jagah me na aaye to akshar chhota karo
  const fit = (value: string, x: number, y: number, max: number, width: number, font: PDFFont, align: "l" | "c" | "r" = "l", color = BLACK) => {
    let size = max;
    while (size > 6 && font.widthOfTextAtSize(value, size) > width) size -= 0.5;
    text(value, x, y, size, font, align, color);
  };
  const rect = (x: number, y: number, w: number, h: number, fill = false, thick = 1) =>
    page.drawRectangle({ x, y: H - y - h, width: w, height: h, borderColor: BLACK, borderWidth: fill ? 0 : thick, color: fill ? BLACK : undefined });
  const line = (x1: number, y1: number, x2: number, y2: number, thick = 0.8) =>
    page.drawLine({ start: { x: x1, y: H - y1 }, end: { x: x2, y: H - y2 }, thickness: thick, color: BLACK });
  const barcode = (value: string, cx: number, y: number, height: number, width: number) => {
    const pattern = code128(value);
    const units = Array.from(pattern, Number).reduce((a, b) => a + b, 0);
    // Har patti poore printer dot (203 dpi) ki ho, warna scan me dikkat hoti hai
    const dot = 72 / 203;
    const unit = Math.max(1, Math.min(4, Math.floor(width / units / dot))) * dot;
    let x = cx - (units * unit) / 2;
    Array.from(pattern, Number).forEach((n, i) => {
      if (i % 2 === 0) page.drawRectangle({ x, y: H - y - height, width: n * unit, height, color: BLACK });
      x += n * unit;
    });
  };
  return { text, fit, rect, line, barcode };
}

export type LabelOptions = { template: Template; storeName: string; logo?: PDFImage; showCourier: boolean };

export async function loadFonts(doc: PDFDocument): Promise<Fonts> {
  return { bold: await doc.embedFont(StandardFonts.HelveticaBold), serif: await doc.embedFont(StandardFonts.TimesRomanBold), regular: await doc.embedFont(StandardFonts.TimesRoman) };
}

export function drawLabel(page: PDFPage, slip: Slip, fonts: Fonts, opt: LabelOptions) {
  const d = read(slip);
  const { bold: B, serif: S } = fonts;
  // Font me jo akshar nahi (jaise Bengali/Hindi) unhe badalne ke bajay label rok dete hain
  const known = new Set(B.getCharacterSet());
  for (const value of [d.name, d.address, d.city, d.seller, d.sellerName, d.gst, d.returnTo, d.product, d.order]) {
    if (Array.from(value).some((ch) => !known.has(ch.codePointAt(0) as number))) {
      throw new Error("address/naam me English ke bahar ke akshar hain");
    }
  }
  return drawPortal(page, d, fonts, opt);
}

// Delhivery panel (one.delhivery.com) wale label jaisa layout. Saare design isi par bante hain,
// sirf sajawat alag hai, taaki kisi me koi jaankari kam na ho.
function drawPortal(page: PDFPage, d: ReturnType<typeof read>, fonts: Fonts, opt: LabelOptions) {
  const { bold: H1, serif: B, regular: N } = fonts;
  const p = pen(page);
  const t = opt.template;
  const x1 = t === "band" ? 34 : 8, x2 = 280;
  const L = x1 + 4, R = x2 - 4, wide = R - L, cx = (x1 + x2) / 2;
  const c2 = x2 - 42, c1 = x2 - 83; // Price / Total column
  const payX = x2 - 61, payC = (payX + x2) / 2;
  const rule = (y: number) => p.line(x1, y, x2, y, t === "minimal" ? 1.6 : 1);
  const lines = (list: string[], x: number, y: number, size: number, font: PDFFont) =>
    list.forEach((l, i) => p.text(l, x, y + i * (size + 1.5), size, font));
  // "Seller:" jaisa bold naam, uske baad normal text
  const field = (label: string, value: string, y: number, width: number, max: number) => {
    const indent = `${label} `;
    const lead = B.widthOfTextAtSize(indent, 9);
    const first = wrap(value, N, 9, width - lead)[0] ?? "";
    const rest = wrap(value.slice(first.length).trim(), N, 9, width);
    const out = [first, ...rest].slice(0, max);
    p.text(label, L, y, 9, B);
    out.forEach((l, i) => p.text(l, i ? L : L + lead, y + i * 10, 9, N));
    return y + out.length * 10;
  };
  if (t !== "minimal") p.rect(8, 8, 272, 416, false, t === "royal" ? 2.5 : 1.5);
  if (t === "royal") p.rect(5, 5, 278, 422, false, 0.7);
  if (t === "band") {
    p.rect(8, 8, 26, 416, true);
    const name = opt.storeName.toUpperCase();
    let size = 15;
    while (size > 8 && B.widthOfTextAtSize(name, size) > 390) size -= 0.5;
    page.drawText(name, { x: 26, y: (H - B.widthOfTextAtSize(name, size)) / 2, size, font: B, color: WHITE, rotate: degrees(90) });
  }

  // Logo | DELHIVERY
  const split = opt.showCourier ? cx : x2;
  if (opt.logo) {
    const k = Math.min((split - x1 - 8) / opt.logo.width, 36 / opt.logo.height);
    const w = opt.logo.width * k, h = opt.logo.height * k;
    page.drawImage(opt.logo, { x: (x1 + split - w) / 2, y: H - 29 - h / 2, width: w, height: h });
  } else p.fit(opt.storeName, (x1 + split) / 2, 36, 22, split - x1 - 8, B, "c");
  if (opt.showCourier) {
    if (t !== "minimal") p.line(cx, 8, cx, 50, 1);
    p.fit("DELHIVERY", (cx + x2) / 2, 36, 20, (x2 - x1) / 2 - 8, H1, "c");
  }
  rule(50);

  p.barcode(d.waybill, cx, 54, 39, wide - 14);
  p.text(d.waybill, cx, 104, 10, B, "c");
  p.text(d.pin, L, 114, 11, N);
  p.text(d.sort, R, 114, 11, B, "r");
  rule(118);

  // Ship To | payment
  p.text("Ship To:", L, 129, 10, B);
  p.fit(d.name.toUpperCase(), L, 141, 11, payX - L - 6, B);
  let size = 10;
  let address: string[] = [];
  for (; size >= 8; size -= 0.5) {
    address = [...wrap(d.address, N, size, payX - L - 6), ...wrap(d.city, N, size, payX - L - 6)];
    if (address.length * (size + 1.5) <= 66) break;
  }
  if (size < 8) throw new Error("address bahut lamba hai, label me poora nahi aata");
  lines(address, L, 152, size, N);
  p.text(`PIN:${d.pin}`, L, 222, 10, B);
  // COD ko kaale box me (Delhivery jaisa design me saada), taaki paisa lena na chhoote
  const inverse = d.cod && t !== "fixed";
  const ink = inverse ? WHITE : BLACK;
  if (inverse) p.rect(payX, 118, x2 - payX, 108, true);
  else if (t === "royal" || t === "band") p.rect(payX + 3, 123, x2 - payX - 6, 98, false, 2);
  if (t !== "minimal") p.line(payX, 118, payX, 226, 1);
  p.text(d.cod ? "COD" : "Pre-paid", payC, 148, 11, B, "c", ink);
  if (d.mode) p.text(d.mode, payC, 161, 11, B, "c", ink);
  const value = Number.isInteger(d.amount) ? String(d.amount) : d.amount.toFixed(2);
  p.text("INR", payC, 185, 11, B, "c", ink);
  p.fit(value, payC, 199, 14, x2 - payX - 10, B, "c", ink);
  rule(226);

  // Seller | Date
  const dateBox = d.date ? c1 : x2;
  let y = 237;
  if (d.sellerName) y = field("Seller:", d.sellerName, y, dateBox - L - 4, 1);
  if (d.sellerAddress) y = field("Address:", d.sellerAddress, y, dateBox - L - 4, d.gst ? 2 : 3);
  if (d.gst) field("GST:", d.gst, y, dateBox - L - 4, 1);
  if (d.date) {
    p.line(c1, 226, c1, 278, 1);
    p.text("Date:", c1 + 4, 249, 9, B);
    lines(wrap(d.date, N, 9, 75).slice(0, 2), c1 + 4, 260, 9, N);
  }
  rule(278);

  // Product table
  const amount = `INR ${Number.isInteger(d.total) ? d.total : d.total.toFixed(2)}`;
  const dark = t === "royal" || t === "band";
  if (dark) p.rect(x1, 278, x2 - x1, 17, true);
  const headInk = dark ? WHITE : BLACK;
  const mid1 = (c1 + c2) / 2, mid2 = (c2 + x2) / 2;
  p.text("Product(Qty)", L, 290, 9, N, "l", headInk);
  p.text("Price", mid1, 290, 9, N, "c", headInk);
  p.text("Total", mid2, 290, 9, N, "c", headInk);
  rule(295);
  let product = wrap(`${d.product}${d.qty ? ` x${d.qty}` : ""}`, N, 9, c1 - L - 4);
  if (product.length > 4) product = [...product.slice(0, 3), `${product[3].slice(0, -3)}...`];
  lines(product, L, 307, 9, N);
  p.fit(amount, mid1, 321, 9, 38, N, "c");
  p.fit(amount, mid2, 321, 9, 38, N, "c");
  rule(341);
  p.text("Total", L, 356, 9, N);
  p.fit(amount, mid1, 356, 9, 38, N, "c");
  p.fit(amount, mid2, 356, 9, 38, N, "c");
  rule(366);
  if (t !== "minimal") {
    p.line(c1, dark ? 295 : 278, c1, 366, 1);
    p.line(c2, dark ? 295 : 278, c2, 366, 1);
  }

  // Order barcode (poora 36 akshar ka ID bahut ghana hota hai, isliye 8 akshar)
  if (d.order) {
    const short = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(d.order) ? d.order.slice(0, 8).toUpperCase() : d.order;
    p.barcode(short, cx, 369, 15, wide - 14);
    p.fit(d.order, cx, 391, 6.5, wide, N, "c");
  }
  rule(394);

  let back: string[] = [];
  let backSize = 9;
  for (; backSize >= 6.5; backSize -= 0.5) {
    back = wrap(`Return Address: ${d.returnTo}`, N, backSize, wide);
    if (back.length * (backSize + 0.5) <= 27) break;
  }
  if (backSize < 6.5) throw new Error("return address bahut lamba hai");
  back.forEach((l, i) => p.text(l, L, 403 + i * (backSize + 0.5), backSize, N));
  return d.waybill;
}
