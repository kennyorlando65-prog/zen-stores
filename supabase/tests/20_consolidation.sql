-- ============================================================
-- 20_consolidation.sql — prove the shared-kilogram maths
--
-- Uses the real seeded catalogue. The phone holder is 0.30 kg at
-- ₦17,150/kg air GZ → Lagos, so solo it bills a whole 1 kg = ₦17,150.
-- Two 0.30 kg orders still fit in one 1 kg step, so each should pay
-- half: ₦8,575.
-- ============================================================

\pset pager off
\set ON_ERROR_STOP off

update public.store_settings set store_open = true where id = 1;

-- The store ships empty (0011), so create the two products this test
-- needs: a light air item and a CBM item.
insert into public.products (title, description, cost_price, item_price, service_fee_pct,
  weight_kg, ship_type, origin, destination, status, quantity)
values ('Phone Holder', 'x', 10000, 12500, 20, 0.30, 'air', 'gz', 'lagos', 'live', 20)
on conflict do nothing;

insert into public.products (title, description, cost_price, item_price, service_fee_pct,
  weight_kg, cbm, ship_type, origin, destination, status, quantity)
values ('Sofa Cover', 'x', 20000, 26000, 20, 2.0, 0.12, 'sea_cbm', 'gz', 'lagos', 'live', 5)
on conflict do nothing;

\echo ''
\echo '=== 0. the rounding rule ==='
select
  public.billed_kg(0.30, 1)   as "0.30kg @1kg",
  public.billed_kg(0.30, 0.5) as "0.30kg @0.5kg",
  public.billed_kg(1.20, 1)   as "1.20kg @1kg",
  public.billed_kg(0, 1)      as "0kg";

\echo ''
\echo '=== 1. solo quote, no batch yet ==='
select
  (q->'solo'->>'cost')         as solo_cost,
  (q->'consolidated'->>'cost') as consolidated_cost,
  (q->'consolidated'->>'saving') as saving,
  (q->'batch')                 as batch
from (select public.consolidation_quote(
  (select id from public.products where title ilike '%Phone Holder%' limit 1),
  1, 'lagos_mainland', null) as q) t;

\echo ''
\echo '=== 2. first customer starts the batch (all-zero uuid) ==='
select
  r->>'shipping_total' as shipping,
  r->>'total'          as total,
  r->'consolidation'   as consolidation
from (select public.place_order(
  jsonb_build_array(jsonb_build_object(
    'product_id', (select id from public.products where title ilike '%Phone Holder%' limit 1),
    'qty', 1)),
  'first@example.com', 'First Buyer', '08011111111',
  '1 Test Street', 'Victoria Island', 'lagos_mainland', null,
  '00000000-0000-0000-0000-000000000000'::uuid) as r) t;

\echo ''
\echo '=== 3. quote again — one real member now ==='
select
  (q->'batch'->>'member_count') as members,
  (q->'batch'->>'existing_weight_kg') as existing_kg,
  (q->'consolidated'->>'cost') as consolidated_cost,
  (q->'consolidated'->>'saving') as saving
from (select public.consolidation_quote(
  (select id from public.products where title ilike '%Phone Holder%' limit 1),
  1, 'lagos_mainland', null) as q) t;

\echo ''
\echo '=== 4. second customer joins the same batch ==='
select
  r->>'shipping_total' as shipping,
  r->>'total'          as total,
  r->'consolidation'   as consolidation
from (select public.place_order(
  jsonb_build_array(jsonb_build_object(
    'product_id', (select id from public.products where title ilike '%Phone Holder%' limit 1),
    'qty', 1)),
  'second@example.com', 'Second Buyer', '08022222222',
  '2 Test Street', 'Victoria Island', 'lagos_mainland', null,
  '00000000-0000-0000-0000-000000000000'::uuid) as r) t;

\echo ''
\echo '=== 5. what each order was charged for freight ==='
select o.email, o.shipping_total, o.total
  from public.orders o order by o.created_at;

\echo ''
\echo '=== 6. batch membership ==='
select m.weight_kg, m.share_amount, o.email
  from public.consolidation_members m
  join public.orders o on o.id = m.order_id
 order by m.created_at;

\echo ''
\echo '=== 7. credits owed to the first buyer ==='
select c.amount, c.settled, o.email
  from public.consolidation_credits c
  join public.orders o on o.id = c.order_id;

\echo ''
\echo '=== 8. a Kano order must NOT join a Lagos batch ==='
do $$
begin
  perform public.place_order(
    jsonb_build_array(jsonb_build_object(
      'product_id', (select id from public.products where title ilike '%Phone Holder%' limit 1),
      'qty', 1)),
    'kano@example.com', 'Kano Buyer', '08033333333',
    '3 Test Street', 'Kano', 'kano', null,
    (select id from public.consolidation_batches where status = 'open' limit 1)
  );
  raise notice 'FAIL — a Kano order joined a Lagos batch';
exception when others then
  raise notice 'PASS — rejected: %', sqlerrm;
end $$;

\echo ''
\echo '=== 9. a CBM product reports consolidation as unsupported ==='
select (public.consolidation_quote(
  (select id from public.products where ship_type = 'sea_cbm' limit 1),
  1, 'lagos_mainland', null)->>'supported') as supported,
  (public.consolidation_quote(
  (select id from public.products where ship_type = 'sea_cbm' limit 1),
  1, 'lagos_mainland', null)->>'reason') as reason;

\echo ''
\echo '=== 10. the order breakdown still adds up ==='
select o.reference,
       o.items_total, o.service_fee_total, o.shipping_total, o.courier_fee,
       (o.items_total + o.service_fee_total + o.shipping_total + o.courier_fee) as sum_of_lines,
       o.total,
       case when (o.items_total + o.service_fee_total + o.shipping_total + o.courier_fee) = o.total
            then 'PASS' else 'FAIL' end as adds_up
  from public.orders o order by o.created_at;
