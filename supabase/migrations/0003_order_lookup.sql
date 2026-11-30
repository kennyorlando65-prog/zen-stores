-- ============================================================
-- 0003 \u2014 guest-safe order lookup + label fix
--
-- A customer who has just checked out is not signed in yet, so the order
-- page cannot read the tables directly. This function is the single
-- controlled way in: reference + email must both match, and it returns
-- only that one order. No public listing, no guessing.
-- ============================================================

create or replace function public.get_order(
  p_reference text,
  p_email text
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_order public.orders;
begin
  select * into v_order
    from public.orders
   where reference = upper(trim(p_reference))
     and lower(email) = lower(trim(p_email))
   limit 1;

  if v_order is null then
    return null;
  end if;

  return jsonb_build_object(
    'order', to_jsonb(v_order),
    'items', coalesce(
      (select jsonb_agg(to_jsonb(i) order by i.id) from public.order_items i where i.order_id = v_order.id),
      '[]'::jsonb
    ),
    'batches', coalesce(
      (select jsonb_agg(to_jsonb(b) order by b.id) from public.order_batches b where b.order_id = v_order.id),
      '[]'::jsonb
    )
  );
end $$;

grant execute on function public.get_order(text, text) to anon, authenticated;

-- A signed-in customer can also open their own order by reference alone.
create or replace function public.get_my_order(p_reference text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_order public.orders;
begin
  select * into v_order
    from public.orders
   where reference = upper(trim(p_reference))
     and (customer_id = auth.uid() or lower(email) = lower(coalesce(auth.jwt()->>'email','')))
   limit 1;

  if v_order is null then return null; end if;

  return jsonb_build_object(
    'order', to_jsonb(v_order),
    'items', coalesce(
      (select jsonb_agg(to_jsonb(i) order by i.id) from public.order_items i where i.order_id = v_order.id),
      '[]'::jsonb
    ),
    'batches', coalesce(
      (select jsonb_agg(to_jsonb(b) order by b.id) from public.order_batches b where b.order_id = v_order.id),
      '[]'::jsonb
    )
  );
end $$;

grant execute on function public.get_my_order(text) to authenticated;

-- Nicer batch labels: "Sea by CBM \u00b7 Guangzhou \u2192 Lagos"
create or replace function public.batch_label(p_type ship_type, p_origin text, p_destination text)
returns text language sql immutable as $$
  select case p_type
    when 'air' then 'Air'
    when 'sea' then 'Sea'
    else 'Sea by CBM'
  end
  || ' \u00b7 '
  || case coalesce(p_origin,'')
       when 'gz' then 'Guangzhou'
       when 'hk' then 'Hong Kong'
       else ''
     end
  || case when coalesce(p_origin,'') <> '' then ' \u2192 ' else '' end
  || case p_destination when 'kano' then 'Kano' else 'Lagos' end;
$$;

-- Rewrite existing labels so old rows read correctly too.
update public.order_batches
   set label = public.batch_label(ship_type, origin, destination);
