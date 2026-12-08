-- ============================================================
-- 40_delete_guard_and_refund.sql
-- ============================================================

\pset pager off
\set ON_ERROR_STOP off

update public.store_settings set store_open = true where id = 1;

-- a fresh product with no orders
insert into public.products (title, description, cost_price, item_price, service_fee_pct,
  weight_kg, ship_type, origin, destination, status, quantity)
values ('Never Ordered', 'x', 1000, 2000, 20, 0.4, 'air', 'gz', 'lagos', 'live', 5);

\echo ''
\echo '=== 1. a product with no orders can be deleted ==='
do $$
begin
  delete from public.products where title = 'Never Ordered';
  raise notice 'PASS — deleted';
exception when others then
  raise notice 'FAIL — %', sqlerrm;
end $$;

\echo ''
\echo '=== 2. an ordered product cannot be deleted ==='
-- The store ships empty (0011), so create a live product to order.
insert into public.products (title, description, cost_price, item_price, service_fee_pct,
  weight_kg, ship_type, origin, destination, status, quantity)
values ('Ordered Item', 'x', 1000, 2000, 20, 0.4, 'air', 'gz', 'lagos', 'live', 5);

select public.place_order(
  jsonb_build_array(jsonb_build_object(
    'product_id', (select id from public.products where status = 'live' limit 1),
    'qty', 1)),
  'del@example.com', 'Del Buyer', '08099999999',
  '9 Test St', 'VI', 'lagos_mainland', null, null,
  'GTBank', '0123456789', 'Del Buyer'
) ->> 'reference' as "order placed";

do $$
begin
  delete from public.products
   where id = (select product_id from public.order_items limit 1);
  raise notice 'FAIL — an ordered product was deleted';
exception when others then
  raise notice 'PASS — blocked: %', sqlerrm;
end $$;

\echo ''
\echo '=== 3. the refund fields were stored ==='
select reference, refund_bank, refund_account_number, refund_account_name
  from public.orders where email = 'del@example.com';

\echo ''
\echo '=== 4. refund fields are optional ==='
select public.place_order(
  jsonb_build_array(jsonb_build_object(
    'product_id', (select id from public.products where status = 'live' limit 1),
    'qty', 1)),
  'norefund@example.com', 'No Refund', '08088888888',
  '8 Test St', 'VI', 'lagos_mainland', null, null
) ->> 'reference' as "order placed";

select reference,
       coalesce(refund_bank, '(null)') as bank,
       coalesce(refund_account_number, '(null)') as acct
  from public.orders where email = 'norefund@example.com';

\echo ''
\echo '=== 5. the order still adds up with refund fields present ==='
select reference,
       (items_total + service_fee_total + shipping_total + courier_fee) = total as adds_up
  from public.orders order by created_at;
