-- Master -> store product sync ka record. Supabase SQL Editor (Master project) me ek baar chalao.
-- Table pehle se ho to sirf missing columns jud jayenge, purana data nahi chhuega.

create table if not exists public.sync_map (
  product_id uuid not null,
  site_id text not null,
  store_product_id text,
  image_map jsonb not null default '{}'::jsonb,
  synced_at timestamptz,
  last_error text,
  primary key (product_id, site_id)
);

alter table public.sync_map add column if not exists store_product_id text;
alter table public.sync_map add column if not exists image_map jsonb not null default '{}'::jsonb;
alter table public.sync_map add column if not exists synced_at timestamptz;
alter table public.sync_map add column if not exists last_error text;

create unique index if not exists sync_map_product_site_uidx on public.sync_map (product_id, site_id);

-- Sirf server (service role) is table ko padhta/likhta hai.
alter table public.sync_map enable row level security;
