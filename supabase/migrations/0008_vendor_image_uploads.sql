-- ============================================================
-- 0008 — vendor product image uploads
--
-- 0007 gave the admin a gallery picker and made the
-- `product-images` bucket admin-only. Vendors still had to
-- paste an image URL, because an authenticated upload with no
-- matching INSERT policy is rejected with:
--   "new row violates row-level security policy"
--
-- This migration lets a vendor upload photos for their own
-- listings, and only their own.
--
-- PATH CONVENTION
--   {vendor_id}/{uuid}.{ext}
--
-- The first path segment is the vendor's user id, and the
-- policy checks it against auth.uid(). Without that check any
-- vendor could overwrite another vendor's product photos.
--
-- WHAT A VENDOR MAY AND MAY NOT DO
--   INSERT  yes, into their own folder
--   UPDATE  yes, in their own folder (re-upload / replace)
--   SELECT  yes, their own folder (so the form can list them)
--   DELETE  NO. Deleting a stored object stays admin-only, so
--           a vendor cannot strip the images off a live
--           product after it has been approved. Removing a
--           photo from the form only drops it from
--           products.images; the object stays in the bucket.
--
-- The admin policies from 0007 are untouched and still apply.
-- ============================================================

-- ---------- INSERT: a vendor may upload into their own folder ----------
drop policy if exists "product_images_vendor_insert" on storage.objects;
create policy "product_images_vendor_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------- UPDATE: a vendor may replace a file in their own folder ----------
drop policy if exists "product_images_vendor_update" on storage.objects;
create policy "product_images_vendor_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------- SELECT: a vendor may list their own folder ----------
-- Public reads of an object go through /object/public/ and do not
-- need a SELECT policy; this one is for the vendor's own form.
drop policy if exists "product_images_vendor_select" on storage.objects;
create policy "product_images_vendor_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- No DELETE policy for vendors, by design. See the header.
