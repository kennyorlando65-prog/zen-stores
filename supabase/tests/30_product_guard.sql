-- ============================================================
-- 30_product_guard.sql — the 0011 change must not weaken 0004
--
-- 0011 added an `auth.uid() is null` escape to guard_product_write so
-- migrations and service-role jobs can write. This proves a real
-- signed-in vendor is still blocked from publishing or repricing.
-- ============================================================

\pset pager off
\set ON_ERROR_STOP off

-- a vendor and a product they own
insert into auth.users (id, email, raw_user_meta_data)
values ('44444444-4444-4444-4444-444444444444', 'vendor2@example.com', '{"full_name":"V2"}'::jsonb)
on conflict (id) do nothing;

update public.profiles set role = 'vendor' where id = '44444444-4444-4444-4444-444444444444';

insert into public.products (vendor_id, title, description, cost_price, item_price,
  service_fee_pct, weight_kg, ship_type, origin, destination, status, quantity)
values ('44444444-4444-4444-4444-444444444444', 'Vendor Test Item', 'x', 1000, 0,
  20, 0.5, 'air', 'gz', 'lagos', 'pending', 5);

\echo ''
\echo '=== 1. a vendor tries to publish their own listing ==='
set role authenticated;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);
do $$
begin
  update public.products set status = 'live' where title = 'Vendor Test Item';
  raise notice 'FAIL — a vendor published their own listing';
exception when insufficient_privilege then
  raise notice 'PASS — blocked: %', sqlerrm;
end $$;

\echo ''
\echo '=== 2. a vendor tries to set the customer price ==='
do $$
begin
  update public.products set item_price = 1 where title = 'Vendor Test Item';
  raise notice 'FAIL — a vendor set the price';
exception when insufficient_privilege then
  raise notice 'PASS — blocked: %', sqlerrm;
end $$;

\echo ''
\echo '=== 3. a vendor edits their own description (must still work) ==='
do $$
begin
  update public.products set description = 'A better description'
   where title = 'Vendor Test Item';
  raise notice 'PASS — description updated';
exception when others then
  raise notice 'FAIL — a legitimate edit was blocked: %', sqlerrm;
end $$;

reset role;
-- reset role does not clear the JWT claim, so clear it explicitly:
-- a trusted context is one with no auth.uid() at all.
select set_config('request.jwt.claim.sub', '', false);

\echo ''
\echo '=== 4. a trusted context (no JWT) can still write ==='
do $$
begin
  update public.products set status = 'live' where title = 'Vendor Test Item';
  raise notice 'PASS — trusted context wrote through';
exception when others then
  raise notice 'FAIL — trusted context blocked: %', sqlerrm;
end $$;
