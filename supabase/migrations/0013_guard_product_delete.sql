-- ============================================================
-- 0013 — a product with order history cannot be deleted
--
-- order_items.product_id is `on delete set null`. Deleting a product
-- that has been ordered therefore does not fail: it silently blanks
-- the link, and the order keeps a title and a price with no product
-- behind it. That is a quiet loss of history, and it makes a refund
-- or a dispute impossible to reconstruct.
--
-- This adds a BEFORE DELETE trigger that refuses the delete and says
-- what to do instead (pause it). The admin UI checks the same thing
-- before offering the button, so the error is a backstop, not the
-- normal path.
-- ============================================================

create or replace function public.guard_product_delete() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_orders int;
begin
  select count(*) into v_orders
    from public.order_items where product_id = old.id;

  if v_orders > 0 then
    raise exception
      'This product appears on % order(s) and cannot be deleted. Pause it instead so the order history stays intact.',
      v_orders
      using errcode = 'P0001';
  end if;

  return old;
end $$;

drop trigger if exists products_guard_delete on public.products;
create trigger products_guard_delete
  before delete on public.products
  for each row execute function public.guard_product_delete();

comment on function public.guard_product_delete() is
  'Refuses to delete a product that appears on any order. Pause it instead.';
