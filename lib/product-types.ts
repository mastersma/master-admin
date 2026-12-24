export const HIGHLIGHT_KEYS = [
  "border", "border_width", "blouse", "saree_fabric", "saree_pattern", "ornamentation",
  "blouse_fabric", "pallu_details", "blouse_pattern", "blouse_color", "brand", "loom_type",
  "fit_shape", "length", "neck", "sleeve_length", "sleeve_styling", "surface_styling",
  "print_or_pattern_type", "net_quantity", "add_on", "type", "generic_name",
  "country_of_origin", "transparency",
] as const;

export type Site = { id: string; name: string; domain: string };

export type SiteContent = {
  enabled: boolean;
  title: string;
  slug: string;
  description: string;
  meta_title: string;
  meta_description: string;
  canonical: string;
  store_category_id: string; // is store ki apni category (store_categories.store_category_id)
  price: string; // is store ka apna selling price
  mrp: string; // is store ka apna MRP (khali ho to price ke barabar)
  focus_keyword: string; // is store ka target keyword (title, meta, description me aata hai)
};

// Ek color ka variant: apni photos aur har size ka stock (sirf naye products ke liye)
export type VariantData = {
  key: string; // form me pehchaan (naye variant ki bhi)
  id?: string; // Master DB id
  color: string;
  color_hex: string;
  images: string[]; // product ki photos me se is color ki (R2 keys)
  stock: Record<string, string>; // size -> stock
  video?: string; // videos/... (upload) ya https link
  price?: string; // khali = product wala price
  sku?: string;
  meta_title?: string;
  meta_description?: string;
  style_note?: string;
};

export type StoreCategory = { site_id: string; id: string; name: string; slug: string };

export type ProductData = {
  id?: string;
  name: string;
  description: string;
  price: string;
  mrp: string;
  category_id: string;
  fabric: string;
  origin: string;
  colors: string;
  sizes: string;
  sku: string;
  stock_quantity: string;
  weight_grams: string;
  featured: boolean;
  highlights: Record<string, string>;
  occasion: string;
  gender: string;
  age_group: string;
  material: string;
  pattern: string;
  video_url: string;
  low_stock_threshold: string;
  buy_price: string;
  product_source_id: string;
  vendor_id: string;
  in_stock: boolean;
  images: string[];
  sites: Record<string, SiteContent>;
  use_variants: boolean; // color-wise photo aur stock chahiye (naya product)
  variants: VariantData[];
};

export const emptyContent: SiteContent = {
  enabled: false, title: "", slug: "", description: "",
  meta_title: "", meta_description: "", canonical: "", store_category_id: "", price: "", mrp: "", focus_keyword: "",
};

export function slugify(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

export const SIZES = ["Free Size", "XS", "S", "M", "L", "XL", "XXL", "XXXL", "4XL", "5XL", "6XL"];

export const HIGHLIGHT_HINTS: Record<(typeof HIGHLIGHT_KEYS)[number], string> = {
  border: "Lace", border_width: "Small Border", blouse: "Separate Blouse Piece", saree_fabric: "Georgette",
  saree_pattern: "Dyed / Washed", ornamentation: "Lace Border", blouse_fabric: "Bangalori Silk",
  pallu_details: "Same as Saree", blouse_pattern: "Solid", blouse_color: "Black", brand: "AruhiHandlooms",
  loom_type: "Handloom", fit_shape: "Fit and Flare", length: "Calf-Length", neck: "Shoulder Straps",
  sleeve_length: "Sleeveless", sleeve_styling: "Shoulder Strap", surface_styling: "Smocking",
  print_or_pattern_type: "Solid", net_quantity: "1", add_on: "Jacket", type: "One Piece",
  generic_name: "Sarees", country_of_origin: "India", transparency: "Opaque",
};
