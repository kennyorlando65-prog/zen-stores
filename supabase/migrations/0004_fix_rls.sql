-- ============================================================
-- 0004 \u2014 fix RLS recursion + block vendor self-approval
--
-- Two real bugs found by testing with live sessions:
--
-- 1. orders_read referenced order_items, and order_items_read referenced
--    orders. Postgres evaluates that as infinite recursion (42P17), so
--    NOBODY could read orders \u2014 not the customer, not the vendor, not the
--    admin. Replaced with SECURITY DEFINER helpers that break the cycle.
--
-- 2. products_vendor_update let a vendor update their own row including
--    `status`, so a vendor could publish their own listing without the
--    admin ever seeing it. A trigger now blocks that.
-- ============================================================

-- ---------- 1. break the recursion ----------

-- Does this order belong to the current user (by id or by email)?
create or replace function public.owns_order(p_order_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.orders o
     where o.id = p_order_id
       and (o.customer_id = auth.uid()
            or lower(o.email) = lower(coalesce(auth.jwt()->>'email','')))
  );
$$;

-- Does this order contain an item belonging to the current vendor?
create or replace function public.vendor_has_item(p_order_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.order_items i
     where i.order_id = p_order_id
       and i.vendor_id = auth.uid()
  );
$$;

grant execute on function public.owns_order(uuid) to authenticated;
grant execute on function public.vendor_has_item(uuid) to authenticated;

-- orders: no cross-table subquery any more
drop policy if exists orders_read on public.orders;
create policy orders_read on public.orders for select
  using (
    public.is_admin()
    or customer_id = auth.uid()
    or lower(email) = lower(coalesce(auth.jwt()->>'email',''))
    or public.vendor_has_item(id)
  );

-- order_items: same, via the helper
drop policy if exists order_items_read on public.order_items;
create policy order_items_read on public.order_items for select
  using (
    public.is_admin()
    or vendor_id = auth.uid()
    or public.owns_order(order_id)
  );

-- order_batches: same
drop policy if exists batches_read on public.order_batches;
create policy batches_read on public.order_batches for select
  using (public.is_admin() or public.owns_order(order_id));

-- ---------- 2. vendors cannot publish or reprice their own listing ----------

create or replace function public.guard_product_write() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Admins may do anything.
  if public.is_admin() then
    return new;
  end if;

  -- A vendor may edit their own listing's descriptive fields, but the
  -- commercial fields and the status belong to the admin.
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

  -- A vendor may only ever create a pending listing.
  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.item_price := 0;
  end if;

  return new;
end $$;

drop trigger if exists products_guard_write on public.products;
create trigger products_guard_write
  before insert or update on public.products
  for each row execute function public.guard_product_write();

-- ---------- 3. keep the storefront honest about stock ----------
-- A listing that hits zero is sold out; restocking brings it back.
create or replace function public.sync_sold_out() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.quantity <= 0 and new.status = 'live' then
    new.status := 'sold_out';
  elsif new.quantity > 0 and new.status = 'sold_out' then
    new.status := 'live';
  end if;
  return new;
end $$;

drop trigger if exists products_sync_sold_out on public.products;
create trigger products_sync_sold_out
  before update of quantity on public.products
  for each row execute function public.sync_sold_out();
