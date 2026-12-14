-- Master admin: WhatsApp review track karne ke liye.
-- Supabase (Master wala project) > SQL Editor me ek baar chalayein.
create table if not exists public.order_review_tracking (
  site_id text not null,
  store_order_id text not null,
  whatsapp_sent_at timestamptz,
  review_received_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (site_id, store_order_id)
);

-- RLS on, koi policy nahi: sirf Master ka server (service role) padh/likh sakta hai.
alter table public.order_review_tracking enable row level security;
