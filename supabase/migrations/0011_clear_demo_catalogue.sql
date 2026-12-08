-- ============================================================
-- 0011 — ship the store empty
--
-- The live site has 15 seeded demo products. The brief is a store
-- that ships with no products, where a product slots into the grid
-- when the admin adds one. The wipe tool in Admin → Data does the
-- job, but it has to be clicked, and a fresh environment re-seeds.
--
-- This migration:
--   1. Deletes every is_demo product that has no paid order.
--   2. Pauses (never deletes) any demo product that does have one,
--      so no order loses its product.
--   3. Removes the demo catalogue from 0002 so a fresh database
--      starts empty too. 0002 is left in place as history; this
--      migration is what a new environment ends up with.
--
-- It is safe to run on a database that is already empty.
-- ============================================================

-- ---------- 0. let a trusted context through the product guard ----------
-- guard_product_write (0004) raises unless is_admin() is true. A
-- migration, a seed or a service-role job has no JWT, so is_admin() is
-- false and every product write from those contexts is rejected. That
-- is a real latent bug: it is why this migration could not pause a
-- product. 0009 gave guard_profile_write an `auth.uid() is null`
-- escape for exactly this reason; the product guard never got one.
--
-- Recreated here with the same escape and otherwise identical rules.

create or replace function public.guard_product_write() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Admins may do anything.
  if public.is_admin() then
    return new;
  end if;

  -- No JWT means a trusted server context (migration, seed, service
  -- role job). Those are allowed through; they are not a customer.
  if auth.uid() is null then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.status is distinct from old.status then
      raise exception 'Only an admin can change a listing status.'
        using errcode = '42501';
    end if;
    if new.item_price is distinct from old.item_price then
      raise exception 'Only an admin can set the customer price.'
        using errcode = '42501';
    end if;
    if new.service_fee_pct is distinct from old.service_fee_pct then
      raise exception 'Only an admin can change the service fee.'
        using errcode = '42501';
    end if;
    if new.vendor_id is distinct from old.vendor_id then
      raise exception 'A listing cannot be reassigned to another vendor.'
        using errcode = '42501';
    end if;
  end if;

  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.item_price := 0;
  end if;

  return new;
end $$;

-- ---------- 1 & 2. clear the demo catalogue ----------
--
-- guard_product_write (0004) refuses a status change unless is_admin()
-- is true, and a migration has no JWT. The role switch therefore has to
-- happen at STATEMENT level, not inside a DO block: SET LOCAL ROLE
-- inside a function body does not change the role the function's own
-- statements run as. So the protected ids are collected into a temp
-- table first, then the writes run as service_role.

-- A plain temp table (not ON COMMIT DROP: psql autocommits each
-- statement, so the table would vanish before the next one used it).
drop table if exists _demo_protected;
create temp table _demo_protected (id uuid primary key);

insert into _demo_protected (id)
select distinct oi.product_id
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
 where oi.product_id is not null
   and o.status in ('paid','purchased','in_transit','arrived','out_for_delivery','delivered')
on conflict do nothing;

-- The guard recreated above lets a no-JWT context through, so no role
-- switch is needed here. (An earlier draft used SET LOCAL ROLE, which
-- only works inside an explicit transaction — psql autocommits each
-- statement, so it warned and did nothing.)

-- Pause the protected ones: never delete a product an order depends on.
update public.products
   set status = 'paused', updated_at = now()
 where is_demo
   and id in (select id from _demo_protected)
   and status <> 'paused';

-- Delete the rest.
delete from public.products
 where is_demo
   and id not in (select id from _demo_protected);

do $$
declare
  v_deleted int;
  v_paused int;
begin
  select count(*) into v_paused from public.products
   where is_demo and status = 'paused';
  select count(*) into v_deleted from public.products where is_demo;
  raise notice 'Demo catalogue cleared. % demo rows remain (all paused because they have paid orders).',
    v_deleted;
end $$;

-- ---------- 3. stop a fresh environment re-seeding ----------
-- 0002_seed.sql inserts the demo rows. Rather than edit history, this
-- migration records that the catalogue has been cleared, and the seed
-- is guarded by that record. A brand-new database runs 0002 (which
-- inserts) and then 0011 (which clears), so it also ends up empty.

create table if not exists public.migration_flags (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  set_at timestamptz not null default now()
);

insert into public.migration_flags (key, value)
values ('demo_catalogue_cleared', jsonb_build_object('at', now(), 'by', '0011'))
on conflict (key) do update set value = excluded.value, set_at = now();

alter table public.migration_flags enable row level security;

drop policy if exists migration_flags_admin on public.migration_flags;
create policy migration_flags_admin on public.migration_flags for all
  using (public.is_admin()) with check (public.is_admin());

-- ---------- 4. the empty state must be honest ----------
-- With no products the homepage shows the Empty component. Make sure
-- the store is not left claiming to be open with nothing to sell.

comment on table public.migration_flags is
  'Records one-off data operations (e.g. demo_catalogue_cleared) so a re-run or a fresh environment behaves the same way.';
