-- ============================================================
-- 0007 — AI-cleaned descriptions + product image uploads
--
-- Two things this migration does:
--
-- 1. Adds `description_raw` so the admin's original pasted text
--    (usually Chinese, copied from Pinduoduo) is preserved.
--    `description` keeps holding the cleaned English that
--    customers actually read on the product page.
--
-- 2. Creates the storage policies for the `product-images`
--    bucket. The bucket already exists and is public for
--    READING, but a public bucket still needs an INSERT policy
--    on storage.objects — without one an authenticated upload
--    is rejected with:
--      "new row violates row-level security policy"
--    There were zero storage policies on this project before
--    this migration, so uploads could never have worked.
--
-- Uploads are admin-only. Vendors keep using the URL field on
-- their upload form; this is the admin's gallery picker.
-- ============================================================

-- ---------- 1. keep the original raw text ----------

alter table public.products
  add column if not exists description_raw text;

comment on column public.products.description_raw is
  'Original text the admin pasted (often Chinese, copied from Pinduoduo). `description` holds the cleaned English version customers see.';

-- ---------- 2. storage policies for product-images ----------
-- public.is_admin() is SECURITY DEFINER, so it resolves correctly
-- when called from a storage policy running as `authenticated`.

drop policy if exists "product_images_admin_insert" on storage.objects;
create policy "product_images_admin_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'product-images' and public.is_admin());

drop policy if exists "product_images_admin_update" on storage.objects;
create policy "product_images_admin_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'product-images' and public.is_admin())
  with check (bucket_id = 'product-images' and public.is_admin());

drop policy if exists "product_images_admin_delete" on storage.objects;
create policy "product_images_admin_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'product-images' and public.is_admin());

-- Listing the bucket (needed if the admin ever re-opens a product
-- to manage its images) is admin-only too. Public reads of an
-- object go through the /object/public/ endpoint and do not need
-- a SELECT policy.
drop policy if exists "product_images_admin_select" on storage.objects;
create policy "product_images_admin_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'product-images' and public.is_admin());
