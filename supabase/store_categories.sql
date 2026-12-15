-- Teeno stores ki categories Master me dikhane ke liye. Master Supabase SQL Editor me ek baar chalao.

create table if not exists public.store_categories (
  site_id text not null,
  store_category_id text not null,
  name text not null,
  slug text not null,
  description text,
  synced_at timestamptz not null default now(),
  primary key (site_id, store_category_id)
);
alter table public.store_categories enable row level security; -- sirf server (service role) padhta/likhta hai

-- Har product ka har store me alag category (us store ki apni category ki id)
alter table public.product_site_content add column if not exists store_category_id text;
