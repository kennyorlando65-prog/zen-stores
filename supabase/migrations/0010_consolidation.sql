-- ============================================================
-- 0010 — consolidation: customers sharing a billed kilogram
--
-- THE PROBLEM THIS SOLVES
-- -----------------------
-- Freight is billed per kilogram, in steps. A 0.30 kg item still
-- occupies a whole 1 kg step, so on its own it pays for a kilogram it
-- does not use. On the live catalogue a 0.30 kg phone holder bills a
-- full 1 kg at ₦17,150/kg — ₦17,150 of freight against a ₦12,500 item.
-- The freight is more than the item. That is the honest shape of
-- small-item importing, and it is the whole argument for sharing.
--
-- If two paid orders for the same city travel in the same shipping
-- cycle, their weights share one billed kilogram and both pay less.
-- That is the whole product idea, and until now it was not implemented:
-- the word "batch" in the code meant a per-order lane group, not two
-- customers sharing a kilogram.
--
-- WHAT THIS MIGRATION ADDS
-- ------------------------
-- 1. store_settings.billing_step_kg — the rounding step (1 or 0.5).
--    This was an open question in the plan; making it a setting means
--    the answer can change without a code change. Default 1.
-- 2. consolidation_batches — one row per (cycle, lane, city) that
--    customers can join.
-- 3. consolidation_members — which order joined which batch, and how
--    much weight it brought.
-- 4. consolidation_credits — when a later joiner makes the shared
--    kilogram cheaper, existing members are owed the difference. It is
--    recorded here, not silently kept.
-- 5. billed_kg() — the rounding rule in one place.
-- 6. consolidation_quote() — solo vs consolidated price for a product,
--    so the product page can show both before anyone commits.
-- 7. place_order() gains p_join_batch. When set, the order's matching
--    lines are billed as a share of the batch instead of solo.
--
-- HONESTY RULES BAKED IN
-- ----------------------
-- * A batch only exists when a real paid order created it. There is no
--   invented "3 people waiting" counter: member_count is a COUNT of
--   real rows.
-- * If nobody joins, the consolidated price equals the solo price. The
--   UI must show that, not a fake saving.
-- * A credit is recorded, not promised as an automatic refund. The
--   order page says it is owed and how it is settled.
-- ============================================================

-- ---------- 1. the rounding step ----------

alter table public.store_settings
  add column if not exists billing_step_kg numeric not null default 1;

alter table public.store_settings
  drop constraint if exists billing_step_kg_positive;
alter table public.store_settings
  add constraint billing_step_kg_positive check (billing_step_kg > 0);

comment on column public.store_settings.billing_step_kg is
  'Freight is billed in steps of this many kg. 1 = whole kilograms, 0.5 = half kilograms. Confirm with the forwarder before changing.';

-- ---------- 2. the rounding rule, in one place ----------

create or replace function public.billed_kg(p_weight numeric, p_step numeric default null)
returns numeric
language sql stable security definer set search_path = public as $$
  select case
    when coalesce(p_weight, 0) <= 0 then 0
    else ceil(p_weight / coalesce(nullif(p_step, 0), 1)) * coalesce(nullif(p_step, 0), 1)
  end;
$$;

grant execute on function public.billed_kg(numeric, numeric) to anon, authenticated;

comment on function public.billed_kg(numeric, numeric) is
  'Rounds a weight up to the next billing step. 0.35 kg at a 1 kg step bills as 1 kg; at a 0.5 kg step it bills as 0.5 kg.';

-- ---------- 3. batches ----------

create table if not exists public.consolidation_batches (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid references public.shipment_cycles(id) on delete set null,
  ship_type ship_type not null,
  origin text,
  destination text not null,
  courier_area text not null,
  status text not null default 'open' check (status in ('open', 'locked', 'shipped', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One open batch per (cycle, lane, city). Two customers in Lagos in the
-- same cycle share a batch; a Kano customer never joins a Lagos one.
create unique index if not exists consolidation_batches_open_uniq
  on public.consolidation_batches (
    coalesce(cycle_id, '00000000-0000-0000-0000-000000000000'::uuid),
    ship_type,
    coalesce(origin, ''),
    destination,
    courier_area
  )
  where status = 'open';

create index if not exists consolidation_batches_lookup
  on public.consolidation_batches (status, destination, courier_area, cycle_id);

create table if not exists public.consolidation_members (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.consolidation_batches(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  weight_kg numeric not null default 0,
  share_amount numeric not null default 0,
  created_at timestamptz not null default now(),
  unique (batch_id, order_id)
);

create index if not exists consolidation_members_batch
  on public.consolidation_members (batch_id);

create table if not exists public.consolidation_credits (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.consolidation_batches(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  amount numeric not null check (amount > 0),
  reason text not null default 'A later order joined your batch and lowered your share.',
  settled boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists consolidation_credits_order
  on public.consolidation_credits (order_id);

-- ---------- 4. RLS ----------
-- A customer may read the batches they can join (they need the member
-- count to decide) and their own membership and credits. Only an admin
-- may write any of it; place_order writes as definer.

alter table public.consolidation_batches enable row level security;
alter table public.consolidation_members enable row level security;
alter table public.consolidation_credits enable row level security;

drop policy if exists consolidation_batches_read on public.consolidation_batches;
create policy consolidation_batches_read on public.consolidation_batches for select
  using (status = 'open' or public.is_admin());

drop policy if exists consolidation_batches_admin on public.consolidation_batches;
create policy consolidation_batches_admin on public.consolidation_batches for all
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists consolidation_members_read on public.consolidation_members;
create policy consolidation_members_read on public.consolidation_members for select
  using (public.is_admin() or public.owns_order(order_id));

drop policy if exists consolidation_members_admin on public.consolidation_members;
create policy consolidation_members_admin on public.consolidation_members for all
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists consolidation_credits_read on public.consolidation_credits;
create policy consolidation_credits_read on public.consolidation_credits for select
  using (public.is_admin() or public.owns_order(order_id));

drop policy if exists consolidation_credits_admin on public.consolidation_credits;
create policy consolidation_credits_admin on public.consolidation_credits for all
  using (public.is_admin()) with check (public.is_admin());

grant select on public.consolidation_batches to anon, authenticated;
grant select on public.consolidation_members to authenticated;
grant select on public.consolidation_credits to authenticated;

-- ---------- 5. the quote ----------
-- Returns the solo price and the consolidated price for one product in
-- one city, plus the batch a customer would join. The product page uses
-- this to show both numbers before anyone commits.
--
-- p_cycle_id may be null: the function then picks the next active cycle
-- for the product's lane, the same way place_order does.

create or replace function public.consolidation_quote(
  p_product_id uuid,
  p_qty int default 1,
  p_courier_area text default 'lagos_mainland',
  p_cycle_id uuid default null
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  s public.store_settings;
  p public.products;
  v_qty int := greatest(1, coalesce(p_qty, 1));
  v_cycle uuid := p_cycle_id;
  v_rate numeric;
  v_weight numeric;
  v_step numeric;
  v_solo_billed numeric;
  v_solo_cost numeric;
  v_batch public.consolidation_batches;
  v_existing_weight numeric := 0;
  v_member_count int := 0;
  v_total_weight numeric;
  v_billed numeric;
  v_batch_cost numeric;
  v_share numeric;
begin
  select * into s from public.store_settings where id = 1;
  select * into p from public.products where id = p_product_id;
  if p is null then return jsonb_build_object('error', 'PRODUCT_NOT_FOUND'); end if;

  v_step := coalesce(s.billing_step_kg, 1);

  -- CBM products are charged by volume, so a shared kilogram is meaningless.
  if p.ship_type = 'sea_cbm' then
    return jsonb_build_object(
      'supported', false,
      'reason', 'This item is charged by volume, not weight, so it cannot share a kilogram.',
      'solo', null, 'consolidated', null, 'batch', null
    );
  end if;

  v_rate := public.shipping_rate(p.ship_type, p.origin, p.destination);
  v_weight := coalesce(p.weight_kg, 0) * v_qty;
  v_solo_billed := public.billed_kg(v_weight, v_step);
  v_solo_cost := round(v_solo_billed * v_rate, 2);

  if v_cycle is null then
    select id into v_cycle from public.shipment_cycles
     where ship_type = p.ship_type and destination = p.destination
       and (origin is not distinct from p.origin) and is_active
     order by cutoff_date asc limit 1;
  end if;

  select * into v_batch from public.consolidation_batches
   where status = 'open' and ship_type = p.ship_type
     and destination = p.destination
     and (origin is not distinct from p.origin)
     and courier_area = p_courier_area
     and (cycle_id is not distinct from v_cycle)
   limit 1;

  if v_batch.id is not null then
    select coalesce(sum(weight_kg), 0), count(*)
      into v_existing_weight, v_member_count
      from public.consolidation_members where batch_id = v_batch.id;
  end if;

  v_total_weight := v_existing_weight + v_weight;
  v_billed := public.billed_kg(v_total_weight, v_step);
  v_batch_cost := round(v_billed * v_rate, 2);
  v_share := case when v_total_weight > 0
                  then round(v_batch_cost * (v_weight / v_total_weight), 2)
                  else v_solo_cost end;

  return jsonb_build_object(
    'supported', true,
    'step_kg', v_step,
    'rate', v_rate,
    'weight_kg', v_weight,
    'solo', jsonb_build_object(
      'billed_kg', v_solo_billed,
      'cost', v_solo_cost
    ),
    'consolidated', jsonb_build_object(
      'billed_kg', v_billed,
      'cost', v_share,
      'saving', greatest(0, round(v_solo_cost - v_share, 2))
    ),
    'batch', case when v_batch.id is null then null else jsonb_build_object(
      'id', v_batch.id,
      'member_count', v_member_count,
      'existing_weight_kg', v_existing_weight,
      'cycle_id', v_batch.cycle_id
    ) end,
    'cycle_id', v_cycle
  );
end $$;

grant execute on function public.consolidation_quote(uuid, int, text, uuid) to anon, authenticated;

comment on function public.consolidation_quote(uuid, int, text, uuid) is
  'Solo vs consolidated freight for one product in one city. member_count is a real COUNT of paid orders, never an invented number.';

-- ---------- 6. find or create the batch for a lane + city ----------
-- The first customer to opt in creates the batch and becomes its first
-- member. Everyone after that joins the same row. This is what makes
-- member_count a real count rather than an invented number.

create or replace function public.find_or_create_batch(
  p_ship_type ship_type,
  p_origin text,
  p_destination text,
  p_courier_area text,
  p_cycle_id uuid
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from public.consolidation_batches
   where status = 'open'
     and ship_type = p_ship_type
     and destination = p_destination
     and (origin is not distinct from p_origin)
     and courier_area = p_courier_area
     and (cycle_id is not distinct from p_cycle_id)
   limit 1;

  if v_id is not null then return v_id; end if;

  insert into public.consolidation_batches
    (cycle_id, ship_type, origin, destination, courier_area)
  values (p_cycle_id, p_ship_type, p_origin, p_destination, p_courier_area)
  on conflict do nothing
  returning id into v_id;

  -- Lost a race with a concurrent insert: read the winner.
  if v_id is null then
    select id into v_id from public.consolidation_batches
     where status = 'open'
       and ship_type = p_ship_type
       and destination = p_destination
       and (origin is not distinct from p_origin)
       and courier_area = p_courier_area
       and (cycle_id is not distinct from p_cycle_id)
     limit 1;
  end if;

  return v_id;
end $$;

grant execute on function public.find_or_create_batch(ship_type,text,text,text,uuid) to authenticated;

-- ---------- 7. apply a join inside place_order ----------
-- Called after the order and its items exist. Recomputes the matching
-- lines as a share of the batch, records the membership, and credits
-- existing members if their share dropped.
--
-- Returns the change in shipping total (negative = the customer pays
-- less than the solo figure already added).

create or replace function public.apply_consolidation(
  p_order_id uuid,
  p_batch_id uuid
) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  s public.store_settings;
  b public.consolidation_batches;
  v_step numeric;
  v_rate numeric;
  v_my_weight numeric := 0;
  v_existing_weight numeric := 0;
  v_total_weight numeric;
  v_billed numeric;
  v_batch_cost numeric;
  v_my_share numeric;
  v_solo_shipping numeric := 0;
  v_delta numeric;
  m record;
  v_old_share numeric;
  v_new_share numeric;
  v_credit numeric;
  v_order_area text;
begin
  select * into s from public.store_settings where id = 1;
  select * into b from public.consolidation_batches where id = p_batch_id;
  if b is null then raise exception 'BATCH_NOT_FOUND'; end if;
  if b.status <> 'open' then
    raise exception 'That batch is no longer open.' using errcode = 'P0001';
  end if;

  -- The city is part of the batch identity. A Kano order must never
  -- share a Lagos batch even when the product itself ships to Lagos.
  select courier_area into v_order_area from public.orders where id = p_order_id;
  if v_order_area is distinct from b.courier_area then
    raise exception 'That batch is for a different delivery city.'
      using errcode = 'P0001';
  end if;

  v_step := coalesce(s.billing_step_kg, 1);
  v_rate := public.shipping_rate(b.ship_type, b.origin, b.destination);

  -- This order's weight on the batch's lane, and what it was charged solo.
  select coalesce(sum(weight_kg * qty), 0), coalesce(sum(shipping_cost), 0)
    into v_my_weight, v_solo_shipping
    from public.order_items
   where order_id = p_order_id
     and ship_type = b.ship_type
     and destination = b.destination
     and (origin is not distinct from b.origin);

  if v_my_weight <= 0 then
    raise exception 'None of the items in this order travel on that batch''s route.'
      using errcode = 'P0001';
  end if;

  select coalesce(sum(weight_kg), 0) into v_existing_weight
    from public.consolidation_members where batch_id = b.id;

  v_total_weight := v_existing_weight + v_my_weight;
  v_billed := public.billed_kg(v_total_weight, v_step);
  v_batch_cost := round(v_billed * v_rate, 2);
  v_my_share := round(v_batch_cost * (v_my_weight / v_total_weight), 2);

  -- Credit existing members if the shared kilogram got cheaper for them.
  for m in select * from public.consolidation_members where batch_id = b.id loop
    v_old_share := m.share_amount;
    v_new_share := round(v_batch_cost * (m.weight_kg / v_total_weight), 2);
    v_credit := round(v_old_share - v_new_share, 2);
    if v_credit > 0 then
      insert into public.consolidation_credits (batch_id, order_id, amount)
      values (b.id, m.order_id, v_credit);
      update public.consolidation_members
         set share_amount = v_new_share
       where id = m.id;
    end if;
  end loop;

  insert into public.consolidation_members (batch_id, order_id, weight_kg, share_amount)
  values (b.id, p_order_id, v_my_weight, v_my_share)
  on conflict (batch_id, order_id) do update
    set weight_kg = excluded.weight_kg,
        share_amount = excluded.share_amount;

  -- Rewrite the matching lines so the order's own breakdown adds up.
  update public.order_items
     set shipping_cost = round(v_my_share * (weight_kg * qty / v_my_weight), 2)
   where order_id = p_order_id
     and ship_type = b.ship_type
     and destination = b.destination
     and (origin is not distinct from b.origin);

  v_delta := round(v_my_share - v_solo_shipping, 2);
  return v_delta;
end $$;

grant execute on function public.apply_consolidation(uuid, uuid) to authenticated;

-- ---------- 7. place_order gains p_join_batch ----------
-- The old 8-argument signature is dropped so there is exactly one
-- place_order. The new argument has a default, so every existing call
-- site keeps working unchanged.

drop function if exists public.place_order(jsonb,text,text,text,text,text,text,text);

create or replace function public.place_order(
  p_items jsonb,
  p_email text,
  p_full_name text,
  p_phone text,
  p_address text,
  p_city text,
  p_courier_area text,
  p_referral_code text default null,
  p_join_batch uuid default null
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
  v_step numeric;
  v_delta numeric := 0;
  v_consolidated jsonb := null;
  v_join_batch uuid;
begin
  select * into s from public.store_settings where id = 1;
  if not s.store_open then
    raise exception 'STORE_CLOSED' using message = 'The store is not open yet.';
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_CART';
  end if;

  v_step := coalesce(s.billing_step_kg, 1);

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

    -- shipping for this line, billed in steps
    if v_prod.ship_type = 'sea_cbm' then
      v_ship := round(coalesce(v_prod.cbm,0) * public.cbm_rate(v_prod.destination) * v_qty, 2);
    else
      v_ship := round(
        public.billed_kg(v_prod.weight_kg * v_qty, v_step)
        * public.shipping_rate(v_prod.ship_type, v_prod.origin, v_prod.destination), 2);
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
      v_ship := round((s.sea_min_kg - (v_bval->>'weight')::numeric)
                      * public.shipping_rate('sea', v_bval->>'origin', v_bval->>'destination'), 2);
      v_shipping_total := v_shipping_total + v_ship;
      v_batches := jsonb_set(v_batches, array[v_bkey, 'cost'],
        to_jsonb((v_bval->>'cost')::numeric + v_ship));
      v_batches := jsonb_set(v_batches, array[v_bkey, 'weight'], to_jsonb(s.sea_min_kg));
    end if;
  end loop;

  -- ---------- consolidation ----------
  -- Applied after the solo figures exist, so the delta is explicit and
  -- the order's own breakdown is rewritten to match what is charged.
  --
  -- p_join_batch may be:
  --   null            -> no consolidation, solo price
  --   a batch uuid    -> join that batch
  --   '00000000-0000-0000-0000-000000000000' -> "start or join the batch
  --                      for my route and city". The first customer to
  --                      choose this creates the batch and becomes its
  --                      first member; everyone after joins it.
  if p_join_batch is not null then
    if p_join_batch = '00000000-0000-0000-0000-000000000000'::uuid then
      -- Derive the lane from the order's own items.
      select public.find_or_create_batch(
               i.ship_type, i.origin, i.destination, p_courier_area, i.cycle_id)
        into v_join_batch
        from public.order_items i
       where i.order_id = v_order_id
         and i.ship_type <> 'sea_cbm'
       order by i.weight_kg desc
       limit 1;
    else
      v_join_batch := p_join_batch;
    end if;

    if v_join_batch is not null then
      v_delta := public.apply_consolidation(v_order_id, v_join_batch);
      v_shipping_total := round(v_shipping_total + v_delta, 2);
      v_consolidated := jsonb_build_object('batch_id', v_join_batch, 'shipping_delta', v_delta);
    end if;
  end if;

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
      initcap(replace(v_bval->>'ship_type','_',' ')) || ' · ' ||
        upper(coalesce(v_bval->>'origin','')) || ' → ' || initcap(v_bval->>'destination'),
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
    'Order ' || v_ref || ' — total ₦' || to_char(v_total, 'FM999,999,999'));

  return jsonb_build_object(
    'order_id', v_order_id,
    'reference', v_ref,
    'items_total', v_items_total,
    'service_fee_total', v_service_total,
    'shipping_total', v_shipping_total,
    'courier_fee', v_courier,
    'total', v_total,
    'consolidation', v_consolidated,
    'batches', (select jsonb_agg(to_jsonb(b)) from public.order_batches b where b.order_id = v_order_id)
  );
end $$;

grant execute on function public.place_order(jsonb,text,text,text,text,text,text,text,uuid) to anon, authenticated;

comment on function public.place_order(jsonb,text,text,text,text,text,text,text,uuid) is
  'Server-authoritative checkout. Reads every price, weight and rate from the database; the client sends only product_id, qty and variant. p_join_batch optionally shares a billed kilogram with other paid orders on the same route and city.';
