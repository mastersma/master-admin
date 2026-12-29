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
  };
}

// ---- Drawing (y upar se ginte hain) ----
type Fonts = { bold: PDFFont; serif: PDFFont };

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
  const fit = (value: string, x: number, y: number, max: number, width: number, font: PDFFont, align: "l" | "c" | "r" = "l") => {
    let size = max;
    while (size > 6 && font.widthOfTextAtSize(value, size) > width) size -= 0.5;
    text(value, x, y, size, font, align);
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
  return { bold: await doc.embedFont(StandardFonts.HelveticaBold), serif: await doc.embedFont(StandardFonts.TimesRomanBold) };
}

export function drawLabel(page: PDFPage, slip: Slip, fonts: Fonts, opt: LabelOptions) {
  const d = read(slip);
  const { bold: B, serif: S } = fonts;
  // Font me jo akshar nahi (jaise Bengali/Hindi) unhe badalne ke bajay label rok dete hain
  const known = new Set(B.getCharacterSet());
  for (const value of [d.name, d.address, d.city, d.seller, d.returnTo, d.product, d.order]) {
    if (Array.from(value).some((ch) => !known.has(ch.codePointAt(0) as number))) {
      throw new Error("address/naam me English ke bahar ke akshar hain");
    }
  }
  const t = opt.template;
  const p = pen(page);
  const band = t === "band";
  const x1 = band ? 34 : 8, x2 = W - 8;
  const L = x1 + 7, R = x2 - 7, wide = R - L, mid = (L + R) / 2;
  const rule = (y: number, thick = 0.8) => p.line(x1, y, x2, y, t === "minimal" ? Math.max(thick, 1) : thick);

  if (t !== "minimal") p.rect(6, 6, W - 12, H - 12, false, t === "royal" ? 2.5 : 1.2);
  if (t === "royal") p.rect(9.5, 9.5, W - 19, H - 19, false, 0.6);
  if (band) {
    p.rect(6, 6, 28, H - 12, true);
    let size = 15;
    const name = opt.storeName.toUpperCase();
    while (size > 8 && S.widthOfTextAtSize(name, size) > H - 40) size -= 0.5;
    page.drawText(name, { x: 25, y: (H - S.widthOfTextAtSize(name, size)) / 2, size, font: S, color: WHITE, rotate: degrees(90) });
  }

  // Header: logo (ya store ka naam) aur courier
  const logoBox = (bx: number, bw: number, align: "l" | "c") => {
    if (opt.logo) {
      const k = Math.min(bw / opt.logo.width, 40 / opt.logo.height);
      const w = opt.logo.width * k, h = opt.logo.height * k;
      page.drawImage(opt.logo, { x: align === "c" ? bx + (bw - w) / 2 : bx, y: H - 33 - h / 2, width: w, height: h });
    } else {
      p.fit(opt.storeName, align === "c" ? bx + bw / 2 : bx, 40, 24, bw, S, align);
    }
  };
  if (t === "fixed") {
    logoBox(L, opt.showCourier ? 128 : wide, "c");
    if (opt.showCourier) {
      p.line(145, 6, 145, 58);
      p.text("DELHIVERY", 213, 39, 18, B, "c");
    }
  } else {
    logoBox(L, wide, t === "minimal" ? "l" : "c");
    if (opt.showCourier) p.text("DELHIVERY", t === "royal" ? mid : R, 55, 7, B, t === "royal" ? "c" : "r");
  }
  rule(58, t === "minimal" ? 2 : 0.8);

  // AWB, PIN, routing code
  p.barcode(d.waybill, L + (wide - 72) / 2, 64, 42, wide - 92);
  p.text(d.waybill, L + (wide - 72) / 2, 117, 10, B, "c");
  p.fit(d.pin, R, 82, 14, 68, B, "r");
  p.fit(d.sort, R, 101, 16, 68, B, "r");
  rule(122);

  // Customer aur payment
  const boxX = R - 80;
  p.text("Shipping Address:", L, 133, 8.5, B);
  const nameSize = 12.5;
  p.fit(d.name, L, 147, nameSize, wide - 90, t === "royal" ? S : B);
  p.text("Phone:", L, 158, 8, B);
  let size = 9.5;
  let lines: string[] = [];
  for (; size >= 8; size -= 0.5) {
    lines = [...wrap(d.address, B, size, wide - 88), ...wrap(d.city, B, size, wide - 88)];
    if (lines.length * (size + 1.5) <= 52) break;
  }
  if (size < 8) throw new Error("address bahut lamba hai, label me poora nahi aata");
  lines.forEach((l, i) => p.text(l, L, 169 + i * (size + 1.5), size, B));
  p.text(`PIN: ${d.pin}`, L, 222, 10, B);
  if (t === "fixed") p.line(boxX - 2, 122, boxX - 2, 226);
  if (t === "royal") p.rect(boxX, 134, 80, 62, false, 1.8);
  if (band) p.rect(boxX, 134, 80, 62, false, 2.5);
  p.text(d.cod ? "COD" : "PREPAID", boxX + 40, 156, 13, B, "c");
  p.fit(d.cod ? money(d.amount) : "No cash", boxX + 40, 181, 15, 74, B, "c");
  rule(226);

  p.text("Seller:", L, 236, 8, B);
  wrap(d.seller, B, 8, wide).slice(0, 2).forEach((l, i) => p.text(l, L, 245 + i * 9, 8, B));
  rule(257);

  // Product table
  const dark = t !== "fixed";
  if (dark) p.rect(x1, 257, x2 - x1, 14, true);
  const head = dark ? WHITE : BLACK;
  p.text("Product", L, 267, 8.5, B, "l", head);
  p.text("Price", R - 58, 267, 8.5, B, "r", head);
  p.text("Total", R, 267, 8.5, B, "r", head);
  if (!dark) rule(271);
  let product = wrap(`${d.product}${d.qty ? ` x${d.qty}` : ""}`, B, 8, wide - 118);
  if (product.length > 3) product = [...product.slice(0, 2), `${product[2].slice(0, -3)}...`];
  product.forEach((l, i) => p.text(l, L, 281 + i * 9, 8, B));
  if (d.hsn) p.text(`HSN: ${d.hsn}`, L, 281 + product.length * 9, 8, B);
  p.fit(money(d.total), R - 58, 281, 8, 56, B, "r");
  p.fit(money(d.total), R, 281, 8, 56, B, "r");
  rule(311);
  p.text("Total", L, 322, 9, B);
  p.fit(money(d.total), R - 58, 322, 9, 57, B, "r");
  p.fit(money(d.total), R, 322, 9, 57, B, "r");
  rule(326);

  // Order barcode, phir alag box me return address
  if (d.order) {
    // Poora 36 akshar ka ID barcode me bahut ghana ho jata hai, isliye admin wala 8 akshar ka number
    const short = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(d.order) ? d.order.slice(0, 8).toUpperCase() : d.order;
    p.barcode(short, (x1 + x2) / 2, 331, 30, x2 - x1 - 16);
    p.fit(d.order, (x1 + x2) / 2, 370, 8, wide, B, "c");
  }
  rule(375, t === "minimal" ? 2 : 0.8);
  p.text("Return Address:", L, 385, 8.5, B);
  let back = wrap(d.returnTo, B, 8, wide);
  let backSize = 8;
  if (back.length > 4) { backSize = 7; back = wrap(d.returnTo, B, backSize, wide); }
  if (back.length > 4) throw new Error("return address bahut lamba hai");
  back.forEach((l, i) => p.text(l, L, 395 + i * (backSize + 1), backSize, B));
  return d.waybill;
}
