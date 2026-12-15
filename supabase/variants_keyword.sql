-- Color variants (sirf naye products) + store ka focus keyword.
-- Master Supabase SQL Editor me ek baar chalao. Purane products par koi asar nahi.

alter table public.product_site_content add column if not exists focus_keyword text;

create table if not exists public.product_color_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  color text not null,
  color_hex text,
  images text[] not null default '{}',
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.product_color_variant_sizes (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_color_variants(id) on delete cascade,
  size text not null,
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  unique (variant_id, size)
);

create index if not exists product_color_variants_product_idx on public.product_color_variants (product_id);

alter table public.product_color_variants enable row level security;       -- sirf server (service role) padhta/likhta hai
alter table public.product_color_variant_sizes enable row level security;
grant all on table public.product_color_variants to service_role;
grant all on table public.product_color_variant_sizes to service_role;

-- Har store me bane variants ki id yaad rakhne ke liye
alter table public.sync_map add column if not exists variant_map jsonb not null default '{}'::jsonb;
