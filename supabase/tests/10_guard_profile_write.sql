-- ============================================================
-- 10_guard_profile_write.sql — prove the escalation is closed
--
-- Run as the `authenticated` role with a JWT sub set, exactly the way
-- PostgREST would run a customer's PATCH. Every block prints PASS/FAIL.
-- ============================================================

\set ON_ERROR_STOP off
\pset pager off

-- ---------- fixtures ----------
-- A plain customer and an admin, created the way signup creates them.
insert into auth.users (id, email, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', 'customer@example.com', '{"full_name":"Customer"}'::jsonb),
  ('22222222-2222-2222-2222-222222222222', 'admin@example.com',    '{"full_name":"Admin"}'::jsonb)
on conflict (id) do nothing;

-- The signup trigger already made both customers. Promote the second one
-- the way the service role does (no JWT => auth.uid() is null => allowed).
update public.profiles set role = 'admin' where id = '22222222-2222-2222-2222-222222222222';

\echo ''
\echo '=== 1. a customer tries to make themselves admin ==='
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
select set_config('request.jwt.claim.role', 'authenticated', false);

do $$
begin
  update public.profiles set role = 'admin'
   where id = '11111111-1111-1111-1111-111111111111';
  raise notice 'FAIL — the customer promoted themselves to admin';
exception when insufficient_privilege then
  raise notice 'PASS — blocked: %', sqlerrm;
end $$;

\echo ''
\echo '=== 2. a customer tries to disable another account ==='
-- An UPDATE that matches no rows raises no error, so this asserts on the
-- row count rather than on an exception. RLS should filter the row out.
do $$
declare n int;
begin
  update public.profiles set is_active = false
   where id = '22222222-2222-2222-2222-222222222222';
  get diagnostics n = row_count;
  if n = 0 then
    raise notice 'PASS — 0 rows matched; RLS hid the other account';
  else
    raise notice 'FAIL — % row(s) changed', n;
  end if;
end $$;

\echo ''
\echo '=== 3. a customer tries to rewrite their referral code ==='
do $$
begin
  update public.profiles set referral_code = 'ZADMIN01'
   where id = '11111111-1111-1111-1111-111111111111';
  raise notice 'FAIL — referral_code was changed';
exception when insufficient_privilege then
  raise notice 'PASS — blocked: %', sqlerrm;
end $$;

\echo ''
\echo '=== 4. a customer edits their own name and phone (must still work) ==='
do $$
begin
  update public.profiles set full_name = 'Ada Obi', phone = '08012345678'
   where id = '11111111-1111-1111-1111-111111111111';
  raise notice 'PASS — name and phone updated';
exception when others then
  raise notice 'FAIL — a legitimate edit was blocked: %', sqlerrm;
end $$;

\echo ''
\echo '=== 5. the admin promotes the customer (must still work) ==='
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$
begin
  update public.profiles set role = 'vendor'
   where id = '11111111-1111-1111-1111-111111111111';
  raise notice 'PASS — admin changed the role';
exception when others then
  raise notice 'FAIL — the admin was blocked: %', sqlerrm;
end $$;

-- put it back so later tests start clean
reset role;
update public.profiles set role = 'customer'
 where id = '11111111-1111-1111-1111-111111111111';

\echo ''
\echo '=== 6. signup metadata cannot choose a role ==='
-- This is the second door: POST /auth/v1/signup with data.role = admin.
insert into auth.users (id, email, raw_user_meta_data)
values ('33333333-3333-3333-3333-333333333333', 'attacker@example.com',
        '{"full_name":"Attacker","role":"admin"}'::jsonb);

select case
  when role = 'customer' then 'PASS — signup with data.role=admin produced role=' || role
  else 'FAIL — signup produced role=' || role
end as result
from public.profiles where id = '33333333-3333-3333-3333-333333333333';

\echo ''
\echo '=== 7. the trigger still fires on a second attempt (no bypass) ==='
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$
begin
  update public.profiles set role = 'admin'
   where id = '11111111-1111-1111-1111-111111111111';
  raise notice 'FAIL — column grant did not stop it';
exception when insufficient_privilege then
  raise notice 'PASS — blocked: %', sqlerrm;
end $$;
reset role;

\echo ''
\echo '=== final state ==='
select email, role, is_active, full_name, phone
  from public.profiles order by email;
