-- Teeno websites har 5 minute me check hoti hain aur band hone ka time record hota hai.
-- MASTER Supabase ke SQL Editor me ek baar chalao. Vercel band ho tab bhi ye chalta rahta hai.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Har store ka abhi ka haal
create table if not exists public.store_uptime_status (
  site_id text primary key,
  checked_at timestamptz not null,
  status_code int,          -- null = website se jawab hi nahi aaya
  is_up boolean not null
);

-- Kab se kab tak band thi
create table if not exists public.store_outages (
  id bigint generated always as identity primary key,
  site_id text not null,
  status_code int,
  down_since timestamptz not null,
  up_at timestamptz          -- null = abhi bhi band
);

create table if not exists public.store_uptime_pending (
  request_id bigint primary key,
  site_id text not null,
  sent_at timestamptz not null default now()
);

alter table public.store_uptime_status enable row level security;
alter table public.store_outages enable row level security;
alter table public.store_uptime_pending enable row level security;

drop policy if exists admin_read on public.store_uptime_status;
create policy admin_read on public.store_uptime_status for select to authenticated using (public.is_admin());
drop policy if exists admin_read on public.store_outages;
create policy admin_read on public.store_outages for select to authenticated using (public.is_admin());
grant select on public.store_uptime_status, public.store_outages to authenticated;

create or replace function public.store_uptime_check() returns void
language plpgsql security definer set search_path = public as $$
declare
  r record;
  up boolean;
begin
  -- 1) Pichhli baar bheji request ka jawab padho
  for r in
    select p.request_id, p.site_id, p.sent_at, h.status_code
    from store_uptime_pending p
    join net._http_response h on h.id = p.request_id
    order by p.sent_at
  loop
    -- 402 = Vercel ne band ki, 5xx / jawab nahi = website kharab
    up := r.status_code is not null and r.status_code <> 402 and r.status_code < 500;

    insert into store_uptime_status (site_id, checked_at, status_code, is_up)
    values (r.site_id, r.sent_at, r.status_code, up)
    on conflict (site_id) do update
      set checked_at = excluded.checked_at, status_code = excluded.status_code, is_up = excluded.is_up;

    if up then
      update store_outages set up_at = r.sent_at where site_id = r.site_id and up_at is null;
    elsif not exists (select 1 from store_outages where site_id = r.site_id and up_at is null) then
      insert into store_outages (site_id, status_code, down_since) values (r.site_id, r.status_code, r.sent_at);
    end if;

    delete from store_uptime_pending where request_id = r.request_id;
  end loop;

  delete from store_uptime_pending where sent_at < now() - interval '1 hour';

  -- 2) Nayi request bhejo
  insert into store_uptime_pending (request_id, site_id)
  select net.http_get(url := rtrim(s.domain::text, '/') || '/', timeout_milliseconds := 20000), s.id::text
  from sites s
  where s.domain::text like 'https://%';
end $$;

revoke all on function public.store_uptime_check() from public, anon, authenticated;

select cron.schedule('store-uptime', '*/5 * * * *', 'select public.store_uptime_check()');
