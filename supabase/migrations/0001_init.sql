-- ============================================================
-- Zen Stores \u2014 core schema
-- Pre-order storefront: Pinduoduo -> Nigeria
-- ============================================================

create extension if not exists "pgcrypto";

-- ---------- enums ----------
do $$ begin
  create type user_role as enum ('admin','vendor','customer');
exception when duplicate_object then null; end $$;

do $$ begin
  create type product_status as enum ('pending','live','paused','rejected','sold_out');
exception when duplicate_object then null; end $$;

do $$ begin
  create type ship_type as enum ('air','sea','sea_cbm');
exception when duplicate_object then null; end $$;

do $$ begin
  create type order_status as enum (
    'awaiting_payment','part_payment','paid','purchased','in_transit',
    'arrived','out_for_delivery','delivered','cancelled','refunded','price_expired'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type payment_status as enum ('unpaid','pending_review','paid','part_paid','refunded');
exception when duplicate_object then null; end $$;

-- ---------- profiles ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  phone text,
  role user_role not null default 'customer',
  referral_code text unique,
  referred_by uuid references public.profiles(id),
  referral_expires_at timestamptz,
  must_change_password boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- store settings (single row) ----------
create table if not exists public.store_settings (
  id int primary key default 1 check (id = 1),
  store_open boolean not null default false,
  store_closed_message text not null default 'Zen Stores is not open yet. We are finishing our first shipment cycle \u2014 check back shortly.',
  -- air rates per kg
  air_gz_lagos numeric not null default 17150,
  air_hk_lagos numeric not null default 18350,
  air_gz_kano  numeric not null default 18850,
  air_hk_kano  numeric not null default 20050,
  -- sea rates per kg
  sea_lagos numeric not null default 3900,
  sea_kano  numeric not null default 4650,
  sea_min_kg numeric not null default 20,
  -- sea by CBM
  cbm_lagos_rate numeric not null default 202500,
  cbm_lagos_clearance numeric not null default 285000,
  cbm_lagos_extra numeric not null default 295000,
  cbm_kano_rate numeric not null default 425000,
  cbm_kano_clearance numeric not null default 0,
  -- courier by area
  courier_lagos_mainland numeric not null default 1605,
  courier_lagos_island numeric not null default 2500,
  courier_kano numeric not null default 2000,
  -- commercial
  default_service_fee_pct numeric not null default 20,
  referral_commission_cap numeric not null default 1000,
  referral_window_days int not null default 30,
  -- payments
  payment_provider text not null default 'manual',   -- manual | paystack | flutterwave
  opay_account_name text not null default 'Zen Stores Ltd',
  opay_account_number text not null default '0000000000',
  opay_bank text not null default 'OPay',
  whatsapp_number text not null default '2348000000000',
  payment_window_hours int not null default 24,
  updated_at timestamptz not null default now()
);

insert into public.store_settings (id) values (1) on conflict (id) do nothing;

-- ---------- categories ----------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  sort_order int not null default 0
);

-- ---------- shipment cycles ----------
create table if not exists public.shipment_cycles (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,          -- Air-GZ-Lagos
  label text not null,
  ship_type ship_type not null,
  origin text,                        -- gz | hk | null
  destination text not null,          -- lagos | kano
  cutoff_date date not null,
  eta_days_min int not null default 14,
  eta_days_max int not null default 21,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- products ----------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid references public.profiles(id) on delete set null,
  title text not null,
  description text,
  category_id uuid references public.categories(id) on delete set null,
  images jsonb not null default '[]'::jsonb,
  pinduoduo_url text,
  cost_price numeric not null default 0,
  vendor_profit numeric not null default 0,
  service_fee_pct numeric not null default 20,
  item_price numeric not null default 0,      -- final customer-facing item price
  weight_kg numeric not null default 0.3,
  cbm numeric,
  ship_type ship_type not null default 'air',
  origin text not null default 'gz',
  destination text not null default 'lagos',
  sea_eligible boolean not null default false,
  status product_status not null default 'pending',
  quantity int not null default 0,
  variants jsonb not null default '[]'::jsonb,  -- [{name:'Colour', options:['Black','White']}]
  ai_note text,
  ai_duplicate_of uuid references public.products(id) on delete set null,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists products_status_idx on public.products(status);
create index if not exists products_vendor_idx on public.products(vendor_id);

-- ---------- orders ----------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  reference text unique not null,
  customer_id uuid references public.profiles(id) on delete set null,
  email text not null,
  full_name text not null,
  phone text not null,
  address text not null,
  city text not null,
  courier_area text not null,
  courier_fee numeric not null default 0,
  items_total numeric not null default 0,
  service_fee_total numeric not null default 0,
  shipping_total numeric not null default 0,
  total numeric not null default 0,
  status order_status not null default 'awaiting_payment',
  payment_status payment_status not null default 'unpaid',
  payment_provider text not null default 'manual',
  receipt_url text,
  referral_code text,
  referral_commission numeric not null default 0,
  admin_note text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists orders_email_idx on public.orders(email);
create index if not exists orders_status_idx on public.orders(status);

-- ---------- order items ----------
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  vendor_id uuid references public.profiles(id) on delete set null,
  title text not null,
  variant text,
  qty int not null default 1,
  unit_price numeric not null default 0,
  cost_price numeric not null default 0,
  service_fee numeric not null default 0,
  weight_kg numeric not null default 0,
  cbm numeric,
  ship_type ship_type not null default 'air',
  origin text not null default 'gz',
  destination text not null default 'lagos',
  cycle_id uuid references public.shipment_cycles(id) on delete set null,
  shipping_cost numeric not null default 0,
  line_total numeric not null default 0
);

create index if not exists order_items_order_idx on public.order_items(order_id);

-- ---------- batches (one per distinct ship lane in an order) ----------
create table if not exists public.order_batches (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  cycle_id uuid references public.shipment_cycles(id) on delete set null,
  label text not null,
  ship_type ship_type not null,
  origin text,
  destination text not null,
  total_weight numeric not null default 0,
  total_cbm numeric,
  shipping_cost numeric not null default 0,
  cutoff_date date
);

-- ---------- payments ----------
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete cascade,
  reference text,
  amount numeric not null default 0,
  sender_name text,
  third_party boolean not null default false,
  real_sender_name text,
  status text not null default 'pending',   -- pending | matched | unmatched | rejected
  note text,
  created_at timestamptz not null default now()
);

-- ---------- refunds ----------
create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  amount numeric not null default 0,
  account_name text,
  account_number text,
  bank text,
  note text,
  screenshot_url text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

-- ---------- admin audit log ----------
create table if not exists public.admin_actions (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_email text,
  action text not null,
  entity text,
  entity_id text,
  detail jsonb,
  created_at timestamptz not null default now()
);

-- ---------- email log (receipts) ----------
create table if not exists public.email_log (
  id uuid primary key default gen_random_uuid(),
  to_email text not null,
  subject text not null,
  body text,
  kind text not null default 'receipt',
  order_id uuid references public.orders(id) on delete set null,
  status text not null default 'queued',   -- queued | sent | failed | skipped
  error text,
  created_at timestamptz not null default now()
);

-- ---------- referral events ----------
create table if not exists public.referral_events (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid references public.profiles(id) on delete cascade,
  code text not null,
  event text not null,          -- click | signup | order
  order_id uuid references public.orders(id) on delete set null,
  amount numeric not null default 0,
  created_at timestamptz not null default now()
);

-- ============================================================
-- helper functions
-- ============================================================

create or replace function public.current_role() returns user_role
language sql stable security definer set search_path = public as $$
  select coalesce((select role from public.profiles where id = auth.uid()), 'customer'::user_role);
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.is_vendor() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'vendor');
$$;

-- reference code: 6 chars, no 0/O/1/I
create or replace function public.gen_reference() returns text
language plpgsql volatile as $$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  out text := '';
  i int;
begin
  for i in 1..6 loop
    out := out || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
  end loop;
  return 'ZS-' || out;
end $$;

-- auto-create profile on signup
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, phone, role, referral_code)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(new.raw_user_meta_data->>'phone', ''),
    coalesce((new.raw_user_meta_data->>'role')::user_role, 'customer'),
    'Z' || upper(substr(replace(new.id::text,'-',''), 1, 7))
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
-- pricing engine (server authoritative)
-- ============================================================

create or replace function public.shipping_rate(
  p_ship_type ship_type, p_origin text, p_destination text
) returns numeric
language plpgsql stable security definer set search_path = public as $$
declare s public.store_settings;
begin
  select * into s from public.store_settings where id = 1;
  if p_ship_type = 'air' then
    if p_destination = 'kano' then
      return case when p_origin = 'hk' then s.air_hk_kano else s.air_gz_kano end;
    else
      return case when p_origin = 'hk' then s.air_hk_lagos else s.air_gz_lagos end;
    end if;
  elsif p_ship_type = 'sea' then
    return case when p_destination = 'kano' then s.sea_kano else s.sea_lagos end;
  end if;
  return 0;
end $$;

create or replace function public.cbm_rate(p_destination text) returns numeric
language plpgsql stable security definer set search_path = public as $$
declare s public.store_settings;
begin
  select * into s from public.store_settings where id = 1;
  if p_destination = 'kano' then
    return s.cbm_kano_rate + s.cbm_kano_clearance;
  end if;
  return s.cbm_lagos_rate + s.cbm_lagos_clearance + s.cbm_lagos_extra;
end $$;

create or replace function public.courier_rate(p_area text) returns numeric
language plpgsql stable security definer set search_path = public as $$
declare s public.store_settings;
begin
  select * into s from public.store_settings where id = 1;
  return case p_area
    when 'lagos_mainland' then s.courier_lagos_mainland
    when 'lagos_island'   then s.courier_lagos_island
    when 'kano'           then s.courier_kano
    else 0 end;
end $$;

-- ============================================================
-- place_order: computes every naira server-side
-- p_items: [{product_id, qty, variant}]
-- ============================================================
create or replace function public.place_order(
  p_items jsonb,
  p_email text,
  p_full_name text,
  p_phone text,
  p_address text,
  p_city text,
  p_courier_area text,
  p_referral_code text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.store_settings;
  v_item jsonb;
  v_prod public.products;
  v_qty int;
  v_order_id uuid;
  v_ref text;
  v_items_total numeric := 0;
  v_service_total numeric := 0;
  v_shipping_total numeric := 0;
  v_courier numeric := 0;
  v_total numeric := 0;
  v_cycle uuid;
  v_cutoff date;
  v_ship numeric;
  v_line numeric;
  v_batch_key text;
  v_batches jsonb := '{}'::jsonb;
  v_batch record;
  v_bkey text;
  v_bval jsonb;
  v_commission numeric := 0;
  v_markup numeric := 0;
  v_referrer uuid;
  v_attempt int := 0;
begin
  select * into s from public.store_settings where id = 1;
  if not s.store_open then
    raise exception 'STORE_CLOSED' using message = 'The store is not open yet.';
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_CART';
  end if;

  -- reference
  loop
    v_attempt := v_attempt + 1;
    v_ref := public.gen_reference();
    exit when not exists (select 1 from public.orders where reference = v_ref);
    if v_attempt > 20 then raise exception 'REFERENCE_COLLISION'; end if;
  end loop;

  insert into public.orders (reference, customer_id, email, full_name, phone, address, city,
                             courier_area, status, payment_status, payment_provider, expires_at)
  values (v_ref, auth.uid(), lower(p_email), p_full_name, p_phone, p_address, p_city,
          p_courier_area, 'awaiting_payment', 'unpaid', s.payment_provider,
          now() + (s.payment_window_hours || ' hours')::interval)
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    select * into v_prod from public.products where id = (v_item->>'product_id')::uuid;
    if v_prod is null then raise exception 'PRODUCT_NOT_FOUND'; end if;
    if v_prod.status <> 'live' then raise exception 'PRODUCT_NOT_AVAILABLE' using message = v_prod.title || ' is not available.'; end if;

    v_qty := greatest(1, coalesce((v_item->>'qty')::int, 1));
    if v_prod.quantity < v_qty then
      raise exception 'INSUFFICIENT_STOCK' using message = v_prod.title || ' has only ' || v_prod.quantity || ' left in this cycle.';
    end if;

    -- cycle for this lane
    select id, cutoff_date into v_cycle, v_cutoff
      from public.shipment_cycles
     where ship_type = v_prod.ship_type
       and destination = v_prod.destination
       and (origin is not distinct from v_prod.origin)
       and is_active
     order by cutoff_date asc limit 1;

    -- shipping for this line
    if v_prod.ship_type = 'sea_cbm' then
      v_ship := round(coalesce(v_prod.cbm,0) * public.cbm_rate(v_prod.destination) * v_qty, 2);
    else
      v_ship := round(v_prod.weight_kg * public.shipping_rate(v_prod.ship_type, v_prod.origin, v_prod.destination) * v_qty, 2);
    end if;

    v_line := round(v_prod.item_price * v_qty, 2);

    insert into public.order_items (order_id, product_id, vendor_id, title, variant, qty,
      unit_price, cost_price, service_fee, weight_kg, cbm, ship_type, origin, destination,
      cycle_id, shipping_cost, line_total)
    values (v_order_id, v_prod.id, v_prod.vendor_id, v_prod.title, v_item->>'variant', v_qty,
      v_prod.item_price, v_prod.cost_price, round(v_prod.cost_price * v_prod.service_fee_pct / 100, 2) * v_qty,
      v_prod.weight_kg, v_prod.cbm, v_prod.ship_type, v_prod.origin, v_prod.destination,
      v_cycle, v_ship, v_line);

    v_items_total := v_items_total + v_line;
    v_service_total := v_service_total + round(v_prod.cost_price * v_prod.service_fee_pct / 100, 2) * v_qty;
    v_shipping_total := v_shipping_total + v_ship;

    -- accumulate batch
    v_batch_key := v_prod.ship_type::text || '|' || coalesce(v_prod.origin,'') || '|' || v_prod.destination;
    if v_batches ? v_batch_key then
      v_batches := jsonb_set(v_batches, array[v_batch_key, 'weight'],
        to_jsonb((v_batches->v_batch_key->>'weight')::numeric + v_prod.weight_kg * v_qty));
      v_batches := jsonb_set(v_batches, array[v_batch_key, 'cbm'],
        to_jsonb(coalesce((v_batches->v_batch_key->>'cbm')::numeric,0) + coalesce(v_prod.cbm,0) * v_qty));
      v_batches := jsonb_set(v_batches, array[v_batch_key, 'cost'],
        to_jsonb((v_batches->v_batch_key->>'cost')::numeric + v_ship));
    else
      v_batches := v_batches || jsonb_build_object(v_batch_key, jsonb_build_object(
        'ship_type', v_prod.ship_type::text, 'origin', v_prod.origin, 'destination', v_prod.destination,
        'weight', v_prod.weight_kg * v_qty, 'cbm', coalesce(v_prod.cbm,0) * v_qty,
        'cost', v_ship, 'cycle_id', v_cycle, 'cutoff', v_cutoff));
    end if;

    -- decrement stock
    update public.products set quantity = quantity - v_qty,
      status = case when quantity - v_qty <= 0 then 'sold_out'::product_status else status end,
      updated_at = now()
     where id = v_prod.id;

    -- referral markup tracking (markup = item price - cost)
    v_markup := v_markup + greatest(0, (v_prod.item_price - v_prod.cost_price)) * v_qty;
  end loop;

  -- sea minimum weight per sea batch
  for v_batch in select key, value from jsonb_each(v_batches) loop
    v_bkey := v_batch.key;
    v_bval := v_batch.value;
    if (v_bval->>'ship_type') = 'sea' and (v_bval->>'weight')::numeric < s.sea_min_kg then
      -- charge the minimum: add the difference at the sea rate
      v_ship := round((s.sea_min_kg - (v_bval->>'weight')::numeric)
                      * public.shipping_rate('sea', v_bval->>'origin', v_bval->>'destination'), 2);
      v_shipping_total := v_shipping_total + v_ship;
      v_batches := jsonb_set(v_batches, array[v_bkey, 'cost'],
        to_jsonb((v_bval->>'cost')::numeric + v_ship));
      v_batches := jsonb_set(v_batches, array[v_bkey, 'weight'], to_jsonb(s.sea_min_kg));
    end if;
  end loop;

  -- courier once per order
  v_courier := public.courier_rate(p_courier_area);
  v_total := v_items_total + v_service_total + v_shipping_total + v_courier;

  -- referral
  if p_referral_code is not null and length(trim(p_referral_code)) > 0 then
    select id into v_referrer from public.profiles where referral_code = upper(trim(p_referral_code)) and role in ('vendor','customer');
    if v_referrer is not null then
      v_commission := least(s.referral_commission_cap, v_markup);
      insert into public.referral_events (referrer_id, code, event, order_id, amount)
      values (v_referrer, upper(trim(p_referral_code)), 'order', v_order_id, v_commission);
    end if;
  end if;

  update public.orders set
    items_total = v_items_total,
    service_fee_total = v_service_total,
    shipping_total = v_shipping_total,
    courier_fee = v_courier,
    total = v_total,
    referral_code = nullif(upper(trim(coalesce(p_referral_code,''))), ''),
    referral_commission = v_commission
  where id = v_order_id;

  -- write batches
  for v_batch in select key, value from jsonb_each(v_batches) loop
    v_bval := v_batch.value;
    insert into public.order_batches (order_id, cycle_id, label, ship_type, origin, destination,
      total_weight, total_cbm, shipping_cost, cutoff_date)
    values (v_order_id,
      nullif(v_bval->>'cycle_id','')::uuid,
      initcap(replace(v_bval->>'ship_type','_',' ')) || ' \u00b7 ' ||
        upper(coalesce(v_bval->>'origin','')) || ' \u2192 ' || initcap(v_bval->>'destination'),
      (v_bval->>'ship_type')::ship_type,
      nullif(v_bval->>'origin',''),
      v_bval->>'destination',
      (v_bval->>'weight')::numeric,
      (v_bval->>'cbm')::numeric,
      (v_bval->>'cost')::numeric,
      nullif(v_bval->>'cutoff','')::date);
  end loop;

  -- queue receipt
  insert into public.email_log (to_email, subject, kind, order_id, status, body)
  values (lower(p_email), 'Your Zen Stores order ' || v_ref, 'receipt', v_order_id, 'queued',
    'Order ' || v_ref || ' \u2014 total \u20a6' || to_char(v_total, 'FM999,999,999'));

  return jsonb_build_object(
    'order_id', v_order_id,
    'reference', v_ref,
    'items_total', v_items_total,
    'service_fee_total', v_service_total,
    'shipping_total', v_shipping_total,
    'courier_fee', v_courier,
    'total', v_total,
    'batches', (select jsonb_agg(to_jsonb(b)) from public.order_batches b where b.order_id = v_order_id)
  );
end $$;

-- ============================================================
-- RLS
-- ============================================================
alter table public.profiles enable row level security;
alter table public.store_settings enable row level security;
alter table public.categories enable row level security;
alter table public.shipment_cycles enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_batches enable row level security;
alter table public.payments enable row level security;
alter table public.refunds enable row level security;
alter table public.admin_actions enable row level security;
alter table public.email_log enable row level security;
alter table public.referral_events enable row level security;

-- profiles
drop policy if exists profiles_self_read on public.profiles;
create policy profiles_self_read on public.profiles for select
  using (id = auth.uid() or public.is_admin());

drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles for update
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- settings: public read (storefront needs rates), admin write
drop policy if exists settings_read on public.store_settings;
create policy settings_read on public.store_settings for select using (true);
drop policy if exists settings_admin_write on public.store_settings;
create policy settings_admin_write on public.store_settings for update using (public.is_admin());

-- categories
drop policy if exists categories_read on public.categories;
create policy categories_read on public.categories for select using (true);
drop policy if exists categories_admin on public.categories;
create policy categories_admin on public.categories for all using (public.is_admin()) with check (public.is_admin());

-- cycles
drop policy if exists cycles_read on public.shipment_cycles;
create policy cycles_read on public.shipment_cycles for select using (true);
drop policy if exists cycles_admin on public.shipment_cycles;
create policy cycles_admin on public.shipment_cycles for all using (public.is_admin()) with check (public.is_admin());

-- products: live products public; vendors see own; admin sees all
drop policy if exists products_public_read on public.products;
create policy products_public_read on public.products for select
  using (status = 'live' or vendor_id = auth.uid() or public.is_admin());

drop policy if exists products_vendor_insert on public.products;
create policy products_vendor_insert on public.products for insert
  with check ((public.is_vendor() and vendor_id = auth.uid()) or public.is_admin());

drop policy if exists products_vendor_update on public.products;
create policy products_vendor_update on public.products for update
  using ((public.is_vendor() and vendor_id = auth.uid()) or public.is_admin())
  with check ((public.is_vendor() and vendor_id = auth.uid()) or public.is_admin());

drop policy if exists products_admin_delete on public.products;
create policy products_admin_delete on public.products for delete using (public.is_admin());

-- orders: customer sees own by email or id; vendor sees orders containing their items; admin all
drop policy if exists orders_read on public.orders;
create policy orders_read on public.orders for select
  using (public.is_admin()
     or customer_id = auth.uid()
     or lower(email) = lower(coalesce(auth.jwt()->>'email',''))
     or exists (select 1 from public.order_items oi where oi.order_id = orders.id and oi.vendor_id = auth.uid()));

drop policy if exists orders_admin_update on public.orders;
create policy orders_admin_update on public.orders for update using (public.is_admin());

drop policy if exists order_items_read on public.order_items;
create policy order_items_read on public.order_items for select
  using (public.is_admin()
     or vendor_id = auth.uid()
     or exists (select 1 from public.orders o where o.id = order_items.order_id
                and (o.customer_id = auth.uid() or lower(o.email) = lower(coalesce(auth.jwt()->>'email','')))));

drop policy if exists batches_read on public.order_batches;
create policy batches_read on public.order_batches for select
  using (public.is_admin()
     or exists (select 1 from public.orders o where o.id = order_batches.order_id
                and (o.customer_id = auth.uid() or lower(o.email) = lower(coalesce(auth.jwt()->>'email','')))));

-- payments / refunds / logs: admin only
drop policy if exists payments_admin on public.payments;
create policy payments_admin on public.payments for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists refunds_admin on public.refunds;
create policy refunds_admin on public.refunds for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists admin_actions_admin on public.admin_actions;
create policy admin_actions_admin on public.admin_actions for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists email_log_admin on public.email_log;
create policy email_log_admin on public.email_log for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists referral_events_read on public.referral_events;
create policy referral_events_read on public.referral_events for select
  using (referrer_id = auth.uid() or public.is_admin());

-- ============================================================
-- grants
-- ============================================================
grant usage on schema public to anon, authenticated;
grant select on public.store_settings, public.categories, public.shipment_cycles to anon, authenticated;
grant select on public.products to anon, authenticated;
grant select, insert, update on public.products to authenticated;
grant select on public.orders, public.order_items, public.order_batches to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select on public.referral_events to authenticated;
grant execute on function public.place_order(jsonb,text,text,text,text,text,text,text) to anon, authenticated;
grant execute on function public.shipping_rate(ship_type,text,text) to anon, authenticated;
grant execute on function public.cbm_rate(text) to anon, authenticated;
grant execute on function public.courier_rate(text) to anon, authenticated;
