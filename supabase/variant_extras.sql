-- Har color variant ki video, price, SKU aur SEO. MASTER Supabase me ek baar chalao.
alter table public.product_color_variants
  add column if not exists video text,
  add column if not exists price_override numeric,
  add column if not exists sku text,
  add column if not exists meta_title text,
  add column if not exists meta_description text,
  add column if not exists style_note text;
