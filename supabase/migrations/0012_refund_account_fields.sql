-- ============================================================
-- 0012 — refund account details on the order
--
-- The brief requires three refund fields: bank, account number,
-- account name. public.refunds already has them, but that table is
-- admin-only and is written when a refund is actually issued — by
-- which point the customer has to be asked, often weeks after they
-- paid, and often after they have stopped reading email.
--
-- Collecting them at checkout, optionally, means a refund can be paid
-- without chasing anyone. They are optional: a customer who does not
-- want to give bank details up front can still order, and the admin
-- asks later.
--
-- These are payment details, not identity documents. Nothing here is
-- a passport, a selfie or a KYC document.
-- ============================================================

alter table public.orders
  add column if not exists refund_bank text,
  add column if not exists refund_account_number text,
  add column if not exists refund_account_name text;

comment on column public.orders.refund_bank is
  'Bank the customer wants a refund paid into. Optional, collected at checkout.';
comment on column public.orders.refund_account_number is
  'Refund account number. Optional. Never shown on a public receipt.';
comment on column public.orders.refund_account_name is
  'Name on the refund account. Optional.';

-- A public receipt is readable by anyone holding the order's secret
-- token, so the account number must not be exposed there. The receipt
-- view (if any) selects explicit columns; this comment records the rule
-- for whoever adds one.
comment on table public.orders is
  'Refund account columns are for the admin and the order owner only. Never include them in a public receipt payload.';

-- place_order gains the three optional fields. Dropped and recreated so
-- there is exactly one signature; every argument after p_courier_area
-- has a default, so existing call sites keep working.
drop function if exists public.place_order(jsonb,text,text,text,text,text,text,text,uuid);

create or replace function public.place_order(
  p_items jsonb,
  p_email text,
  p_full_name text,
  p_phone text,
  p_address text,
  p_city text,
  p_courier_area text,
  p_referral_code text default null,
  p_join_batch uuid default null,
  p_refund_bank text default null,
  p_refund_account_number text default null,
  p_refund_account_name text default null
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
    raise exception 'The store is not open yet.' using errcode = 'P0001';
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_CART' using errcode = 'P0001';
  end if;

  v_step := coalesce(s.billing_step_kg, 1);

  loop
    v_attempt := v_attempt + 1;
    v_ref := public.gen_reference();
    exit when not exists (select 1 from public.orders where reference = v_ref);
    if v_attempt > 20 then raise exception 'REFERENCE_COLLISION'; end if;
  end loop;

  insert into public.orders (reference, customer_id, email, full_name, phone, address, city,
                             courier_area, status, payment_status, payment_provider, expires_at,
                             refund_bank, refund_account_number, refund_account_name)
  values (v_ref, auth.uid(), lower(p_email), p_full_name, p_phone, p_address, p_city,
          p_courier_area, 'awaiting_payment', 'unpaid', s.payment_provider,
          now() + (s.payment_window_hours || ' hours')::interval,
          nullif(trim(coalesce(p_refund_bank,'')), ''),
          nullif(trim(coalesce(p_refund_account_number,'')), ''),
          nullif(trim(coalesce(p_refund_account_name,'')), ''))
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    select * into v_prod from public.products where id = (v_item->>'product_id')::uuid;
    if v_prod is null then raise exception 'PRODUCT_NOT_FOUND'; end if;
    if v_prod.status <> 'live' then
      raise exception '% is not available.', v_prod.title using errcode = 'P0001';
    end if;

    v_qty := greatest(1, coalesce((v_item->>'qty')::int, 1));
    if v_prod.quantity < v_qty then
      raise exception '% has only % left in this cycle.', v_prod.title, v_prod.quantity
        using errcode = 'P0001';
    end if;

    select id, cutoff_date into v_cycle, v_cutoff
      from public.shipment_cycles
     where ship_type = v_prod.ship_type
       and destination = v_prod.destination
       and (origin is not distinct from v_prod.origin)
       and is_active
     order by cutoff_date asc limit 1;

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

    update public.products set quantity = quantity - v_qty,
      status = case when quantity - v_qty <= 0 then 'sold_out'::product_status else status end,
      updated_at = now()
     where id = v_prod.id;

    v_markup := v_markup + greatest(0, (v_prod.item_price - v_prod.cost_price)) * v_qty;
  end loop;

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

  if p_join_batch is not null then
    if p_join_batch = '00000000-0000-0000-0000-000000000000'::uuid then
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

  v_courier := public.courier_rate(p_courier_area);
  v_total := v_items_total + v_service_total + v_shipping_total + v_courier;

  if p_referral_code is not null and length(trim(p_referral_code)) > 0 then
    select id into v_referrer from public.profiles
     where referral_code = upper(trim(p_referral_code)) and role in ('vendor','customer');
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

grant execute on function public.place_order(jsonb,text,text,text,text,text,text,text,uuid,text,text,text)
  to anon, authenticated;
