-- Har store ka apna price aur MRP. Master Supabase SQL Editor me ek baar chalao.
-- Purane products me ye khali rehta hai, tab Master wala price hi store ko jata hai.
alter table public.product_site_content add column if not exists price numeric;
alter table public.product_site_content add column if not exists mrp numeric;
