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
};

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
  images: string[];
  sites: Record<string, SiteContent>;
};

export const emptyContent: SiteContent = {
  enabled: false, title: "", slug: "", description: "",
  meta_title: "", meta_description: "", canonical: "",
};

export function slugify(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}
