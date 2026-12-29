-- Master admin: RTO parcel haath me mil gaya, iska mark.
-- Supabase (Master wala project) > SQL Editor me ek baar chalayein.
create table if not exists public.order_rto_received (
  site_id text not null,
  store_order_id text not null,
  received_at timestamptz not null default now(),
  primary key (site_id, store_order_id)
);

-- RLS on, koi policy nahi: sirf Master ka server (service role) padh/likh sakta hai.
alter table public.order_rto_received enable row level security;
