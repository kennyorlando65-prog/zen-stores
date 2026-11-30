-- ============================================================
-- Zen Stores \u2014 seed data
-- Rates, categories, shipment cycles, demo catalogue, admin user
-- ============================================================

-- ---------- rates (all admin-editable in the panel) ----------
update public.store_settings set
  store_open = false,
  air_gz_lagos = 17150,
  air_hk_lagos = 18350,
  air_gz_kano  = 18850,
  air_hk_kano  = 20050,
  sea_lagos = 3900,
  sea_kano  = 4650,
  sea_min_kg = 20,
  cbm_lagos_rate = 202500,
  cbm_lagos_clearance = 285000,
  cbm_lagos_extra = 295000,
  cbm_kano_rate = 425000,
  cbm_kano_clearance = 0,
  courier_lagos_mainland = 1605,
  courier_lagos_island = 2500,
  courier_kano = 2000,
  default_service_fee_pct = 20,
  referral_commission_cap = 1000,
  referral_window_days = 30,
  payment_provider = 'manual',
  opay_account_name = 'Zen Stores Ltd',
  opay_account_number = '8123456789',
  opay_bank = 'OPay',
  whatsapp_number = '2348012345678',
  payment_window_hours = 24,
  updated_at = now()
where id = 1;

-- ---------- categories ----------
insert into public.categories (slug, name, sort_order) values
  ('home-kitchen', 'Home & Kitchen', 1),
  ('audio', 'Audio', 2),
  ('phone-accessories', 'Phone Accessories', 3),
  ('smart-home', 'Smart Home', 4),
  ('fashion', 'Fashion', 5),
  ('beauty', 'Beauty & Skincare', 6),
  ('bags', 'Bags & Travel', 7),
  ('appliances', 'Appliances', 8)
on conflict (slug) do nothing;

-- ---------- shipment cycles (8 lanes, never mixed) ----------
insert into public.shipment_cycles (code, label, ship_type, origin, destination, cutoff_date, eta_days_min, eta_days_max) values
  ('Air-GZ-Lagos', 'Air \u00b7 Guangzhou \u2192 Lagos', 'air', 'gz', 'lagos', current_date + 12, 14, 21),
  ('Air-HK-Lagos', 'Air \u00b7 Hong Kong \u2192 Lagos', 'air', 'hk', 'lagos', current_date + 12, 14, 21),
  ('Air-GZ-Kano',  'Air \u00b7 Guangzhou \u2192 Kano',  'air', 'gz', 'kano',  current_date + 12, 14, 21),
  ('Air-HK-Kano',  'Air \u00b7 Hong Kong \u2192 Kano',  'air', 'hk', 'kano',  current_date + 12, 14, 21),
  ('Sea-Lagos',    'Sea \u00b7 Lagos',             'sea', 'gz', 'lagos', current_date + 21, 60, 90),
  ('Sea-Kano',     'Sea \u00b7 Kano',              'sea', 'gz', 'kano',  current_date + 21, 60, 90),
  ('Sea-CBM-Lagos','Sea by CBM \u00b7 Lagos',      'sea_cbm', 'gz', 'lagos', current_date + 21, 60, 90),
  ('Sea-CBM-Kano', 'Sea by CBM \u00b7 Kano',       'sea_cbm', 'gz', 'kano',  current_date + 21, 60, 90)
on conflict (code) do nothing;

-- ---------- demo catalogue ----------
-- Every row is is_demo = true so the admin can wipe it in one click.
-- Weights and prices are placeholders.
do $$
declare
  v_vendor uuid;
  v_cat uuid;
begin
  -- a demo vendor so the vendor dashboard has data
  select id into v_vendor from public.profiles where role = 'vendor' limit 1;

  -- 1. Phone holder \u2014 the worked example product
  select id into v_cat from public.categories where slug = 'phone-accessories';
  insert into public.products (vendor_id, title, description, category_id, images, pinduoduo_url,
    cost_price, vendor_profit, service_fee_pct, item_price, weight_kg, ship_type, origin, destination,
    sea_eligible, status, quantity, variants, is_demo)
  values (v_vendor,
    'Adjustable Phone Holder Stand',
    'Folds flat, holds any phone at the angle you want. Sits on a desk, a bedside table or a kitchen counter. Aluminium arm with a silicone pad so the phone does not slide.',
    v_cat,
    '["https://static.teamily.ai/sites/9edac65b-53dc-48b1-816f-92094a42b49e/images/zen_product_shots_v7/zen_product_shots.png"]'::jsonb,
    'https://mobile.yangkeduo.com/goods.html?goods_id=demo1',
    12500, 0, 20, 12500, 0.3, 'air', 'gz', 'lagos', false, 'live', 40,
    '[{"name":"Colour","options":["Black","Silver","White"]}]'::jsonb, true);

  -- 2. Headphones
  select id into v_cat from public.categories where slug = 'audio';
  insert into public.products (vendor_id, title, description, category_id, images, pinduoduo_url,
    cost_price, vendor_profit, service_fee_pct, item_price, weight_kg, ship_type, origin, destination,
    sea_eligible, status, quantity, variants, is_demo)
  values (v_vendor,
    'Wireless Over-Ear Headphones',
    'Over-ear, cushioned, with active noise cancelling and about 40 hours of playback. Folds into its own case. Bluetooth 5.3, USB-C charging.',
    v_cat,
    '["https://static.teamily.ai/sites/9edac65b-53dc-48b1-816f-92094a42b49e/images/zen_product_shots_v6/zen_product_shots.png"]'::jsonb,
    'https://mobile.yangkeduo.com/goods.html?goods_id=demo2',
    28000, 2000, 20, 30000, 0.55, 'air', 'gz', 'lagos', false, 'live', 25,
    '[{"name":"Colour","options":["White","Black"]}]'::jsonb, true);

  -- 3. Robot vacuum \u2014 sea eligible
  select id into v_cat from public.categories where slug = 'appliances';
  insert into public.products (vendor_id, title, description, category_id, images, pinduoduo_url,
    cost_price, vendor_profit, service_fee_pct, item_price, weight_kg, ship_type, origin, destination,
    sea_eligible, status, quantity, variants, is_demo)
  values (v_vendor,
    'Robot Vacuum Cleaner',
    'Sweeps and mops in one pass, maps the room, and returns to its dock on its own. App control, scheduled cleaning, and a 3-hour battery. Ships by air or by sea \u2014 sea is cheaper per kilogram but takes 2\u20133 months.',
    v_cat,
    '["https://static.teamily.ai/sites/9edac65b-53dc-48b1-816f-92094a42b49e/images/zen_product_shots_v9/zen_product_shots.png"]'::jsonb,
    'https://mobile.yangkeduo.com/goods.html?goods_id=demo3',
    96000, 6000, 20, 102000, 3.2, 'air', 'hk', 'lagos', true, 'live', 8,
    '[]'::jsonb, true);

  -- 4. CCTV camera
  select id into v_cat from public.categories where slug = 'smart-home';
  insert into public.products (vendor_id, title, description, category_id, images, pinduoduo_url,
    cost_price, vendor_profit, service_fee_pct, item_price, weight_kg, ship_type, origin, destination,
    sea_eligible, status, quantity, variants, is_demo)
  values (v_vendor,
    'Indoor Security Camera',
    '1080p indoor camera with two-way audio, night vision and motion alerts to your phone. Records to a microSD card. Works on 2.4GHz Wi-Fi.',
    v_cat,
    '["https://static.teamily.ai/sites/9edac65b-53dc-48b1-816f-92094a42b49e/images/zen_product_shots_v4/zen_product_shots.png"]'::jsonb,
    'https://mobile.yangkeduo.com/goods.html?goods_id=demo4',
    34500, 2500, 20, 37000, 0.45, 'air', 'gz', 'lagos', false, 'live', 30,
    '[]'::jsonb, true);

  -- 5. Hoodie
  select id into v_cat from public.categories where slug = 'fashion';
  insert into public.products (vendor_id, title, description, category_id, images, pinduoduo_url,
    cost_price, vendor_profit, service_fee_pct, item_price, weight_kg, ship_type, origin, destination,
    sea_eligible, status, quantity, variants, is_demo)
  values (v_vendor,
    'Oversized Fleece Hoodie',
    'Heavyweight brushed fleece, dropped shoulders, kangaroo pocket. Runs oversized \u2014 take your normal size for a relaxed fit. Unisex.',
    v_cat,
    '["https://static.teamily.ai/sites/9edac65b-53dc-48b1-816f-92094a42b49e/images/zen_product_shots_v12/zen_product_shots.png"]'::jsonb,
    'https://mobile.yangkeduo.com/goods.html?goods_id=demo5',
    18900, 1500, 20, 20400, 0.7, 'air', 'gz', 'lagos', true, 'live', 50,
    '[{"name":"Size","options":["S","M","L","XL","XXL"]},{"name":"Colour","options":["Beige","Black","Grey"]}]'::jsonb, true);

  -- 6. Skincare set
  select id into v_cat from public.categories where slug = 'beauty';
  insert into public.products (vendor_id, title, description, category_id, images, pinduoduo_url,
    cost_price, vendor_profit, service_fee_pct, item_price, weight_kg, ship_type, origin, destination,
    sea_eligible, status, quantity, variants, is_demo)
  values (v_vendor,
    'Skincare Set \u2014 3 Piece',
    'Cleanser, toner and moisturiser in one box. Fragrance-free, suitable for normal to dry skin. 100ml each.',
    v_cat,
    '["https://static.teamily.ai/sites/9edac65b-53dc-48b1-816f-92094a42b49e/images/zen_product_shots_v5/zen_product_shots.png"]'::jsonb,
    'https://mobile.yangkeduo.com/goods.html?goods_id=demo6',
    15400, 1200, 20, 16600, 0.5, 'air', 'gz', 'lagos', false, 'live', 35,
    '[]'::jsonb, true);

  -- 7. Speaker
  select id into v_cat from public.categories where slug = 'audio';
  insert into public.products (vendor_id, title, description, category_id, images, pinduoduo_url,
    cost_price, vendor_profit, service_fee_pct, item_price, weight_kg, ship_type, origin, destination,
    sea_eligible, status, quantity, variants, is_demo)
  values (v_vendor,
    'Portable Bluetooth Speaker',
    'Pocket-sized, 12 hours of playback, IPX6 splash resistant. Pairs with a second unit for stereo. USB-C.',
    v_cat,
    '["https://static.teamily.ai/sites/9edac65b-53dc-48b1-816f-92094a42b49e/images/zen_product_shots_v3/zen_product_shots.png"]'::jsonb,
    'https://mobile.yangkeduo.com/goods.html?goods_id=demo7',
    21000, 1800, 20, 22800, 0.4, 'air', 'gz', 'lagos', false, 'live', 28,
    '[{"name":"Colour","options":["Charcoal","Navy","Sand"]}]'::jsonb, true);

  -- 8. Water bottle
  select id into v_cat from public.categories where slug = 'home-kitchen';
  insert into public.products (vendor_id, title, description, category_id, images, pinduoduo_url,
    cost_price, vendor_profit, service_fee_pct, item_price, weight_kg, ship_type, origin, destination,
    sea_eligible, status, quantity, variants, is_demo)
  values (v_vendor,
    'Insulated Water Bottle 750ml',
    'Double-walled stainless steel. Keeps cold drinks cold for 24 hours and hot drinks hot for 12. Leak-proof lid, fits a car cup holder.',
    v_cat,
    '["https://static.teamily.ai/sites/9edac65b-53dc-48b1-816f-92094a42b49e/images/zen_product_shots/zen_product_shots.png"]'::jsonb,
    'https://mobile.yangkeduo.com/goods.html?goods_id=demo8',
    8900, 800, 20, 9700, 0.45, 'air', 'gz', 'lagos', true, 'live', 60,
    '[{"name":"Colour","options":["Sage","Black","Cream"]}]'::jsonb, true);

  -- 9. Power bank
  select id into v_cat from public.categories where slug = 'phone-accessories';
  insert into public.products (vendor_id, title, description, category_id, images, pinduoduo_url,
    cost_price, vendor_profit, service_fee_pct, item_price, weight_kg, ship_type, origin, destination,
    sea_eligible, status, quantity, variants, is_demo)
  values (v_vendor,
    '10,000mAh Power Bank',
    'Charges a phone about twice. 20W USB-C in and out, plus USB-A. Airline safe. Digital charge readout.',
    v_cat,
    '["https://static.teamily.ai/sites/9edac65b-53dc-48b1-816f-92094a42b49e/images/zen_product_shots_v11/zen_product_shots.png"]'::jsonb,
    'https://mobile.yangkeduo.com/goods.html?goods_id=demo9',
    19500, 1500, 20, 21000, 0.35, 'air', 'gz', 'lagos', false, 'live', 45,
    '[]'::jsonb, true);

  -- 10. TWS earbuds
  select id into v_cat from public.categories where slug = 'audio';
  insert into public.products (vendor_id, title, description, category_id, images, pinduoduo_url,
    cost_price, vendor_profit, service_fee_pct, item_price, weight_kg, ship_type, origin, destination,
    sea_eligible, status, quantity, variants, is_demo)
  values (v_vendor,
    'True Wireless Earbuds',
    'In-ear, with a charging case good for about 24 hours total. Touch controls, low-latency mode for video, USB-C.',
    v_cat,
    '["https://static.teamily.ai/sites/9edac65b-53dc-48b1-816f-92094a42b49e/images/zen_product_shots_v10/zen_product_shots.png"]'::jsonb,
    'https://mobile.yangkeduo.com/goods.html?goods_id=demo10',
    16800, 1200, 20, 18000, 0.2, 'air', 'gz', 'lagos', false, 'live', 55,
    '[{"name":"Colour","options":["White","Black"]}]'::jsonb, true);

  -- 11. Smart watch
  select id into v_cat from public.categories where slug = 'smart-home';
  insert into public.products (vendor_id, title, description, category_id, images, pinduoduo_url,
    cost_price, vendor_profit, service_fee_pct, item_price, weight_kg, ship_type, origin, destination,
    sea_eligible, status, quantity, variants, is_demo)
  values (v_vendor,
    'Smart Watch',
    'Square AMOLED display, heart rate and sleep tracking, 100+ workout modes, 7-day battery. Silicone strap, 20mm quick release.',
    v_cat,
    '["https://static.teamily.ai/sites/9edac65b-53dc-48b1-816f-92094a42b49e/images/zen_product_shots_v2/zen_product_shots.png"]'::jsonb,
    'https://mobile.yangkeduo.com/goods.html?goods_id=demo11',
    42000, 3000, 20, 45000, 0.25, 'air', 'hk', 'lagos', false, 'live', 20,
    '[{"name":"Strap","options":["Black","Beige","Navy"]}]'::jsonb, true);

  -- 12. Backpack
  select id into v_cat from public.categories where slug = 'bags';
  insert into public.products (vendor_id, title, description, category_id, images, pinduoduo_url,
    cost_price, vendor_profit, service_fee_pct, item_price, weight_kg, ship_type, origin, destination,
    sea_eligible, status, quantity, variants, is_demo)
  values (v_vendor,
    'Canvas Backpack',
    'Waxed canvas with leather trim. Padded 15-inch laptop sleeve, two side pockets, water-resistant lining. About 22 litres.',
    v_cat,
    '["https://static.teamily.ai/sites/9edac65b-53dc-48b1-816f-92094a42b49e/images/zen_product_shots_v8/zen_product_shots.png"]'::jsonb,
    'https://mobile.yangkeduo.com/goods.html?goods_id=demo12',
    24500, 2000, 20, 26500, 0.8, 'air', 'gz', 'lagos', true, 'live', 22,
    '[{"name":"Colour","options":["Olive","Black"]}]'::jsonb, true);

  -- 13. Sea-only demo (bulk) \u2014 shows the sea lane and the 20kg minimum
  select id into v_cat from public.categories where slug = 'home-kitchen';
  insert into public.products (vendor_id, title, description, category_id, images, pinduoduo_url,
    cost_price, vendor_profit, service_fee_pct, item_price, weight_kg, ship_type, origin, destination,
    sea_eligible, status, quantity, variants, is_demo)
  values (v_vendor,
    'Bulk Storage Bins \u2014 Set of 6',
    'Six stackable 40-litre bins with clip lids. Heavy and bulky, so this one only ships by sea. Sea has a 20kg minimum per shipment, which is why the freight line is larger than the item line.',
    v_cat,
    '[]'::jsonb,
    'https://mobile.yangkeduo.com/goods.html?goods_id=demo13',
    38000, 3000, 20, 41000, 6.5, 'sea', 'gz', 'lagos', true, 'live', 12,
    '[]'::jsonb, true);

  -- 14. CBM demo \u2014 sea only, priced by volume
  select id into v_cat from public.categories where slug = 'appliances';
  insert into public.products (vendor_id, title, description, category_id, images, pinduoduo_url,
    cost_price, vendor_profit, service_fee_pct, item_price, weight_kg, cbm, ship_type, origin, destination,
    sea_eligible, status, quantity, variants, is_demo)
  values (v_vendor,
    'Folding Study Desk',
    'Folds flat for shipping, opens to a 100cm desk with a steel frame. Charged by volume, not weight \u2014 the full shipping cost is shown on this page before you check out.',
    v_cat,
    '[]'::jsonb,
    'https://mobile.yangkeduo.com/goods.html?goods_id=demo14',
    52000, 4000, 20, 56000, 12, 0.5, 'sea_cbm', 'gz', 'lagos', true, 'live', 10,
    '[{"name":"Top","options":["Oak","White"]}]'::jsonb, true);
end $$;

-- ---------- admin user ----------
-- Login: admin@zenstores.ng / ZenAdmin#2026  (prompted to change on first login)
do $$
declare
  v_uid uuid := gen_random_uuid();
begin
  if not exists (select 1 from auth.users where email = 'admin@zenstores.ng') then
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, email_change, email_change_token_new, recovery_token
    ) values (
      '00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated',
      'admin@zenstores.ng', crypt('ZenAdmin#2026', gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Zen Stores Admin","role":"admin"}'::jsonb,
      now(), now(), '', '', '', ''
    );

    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_uid, v_uid::text,
      jsonb_build_object('sub', v_uid::text, 'email', 'admin@zenstores.ng', 'email_verified', true),
      'email', now(), now(), now());

    update public.profiles set role = 'admin', must_change_password = true, full_name = 'Zen Stores Admin'
     where id = v_uid;
  end if;

  -- demo vendor
  if not exists (select 1 from auth.users where email = 'vendor@zenstores.ng') then
    v_uid := gen_random_uuid();
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, email_change, email_change_token_new, recovery_token
    ) values (
      '00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated',
      'vendor@zenstores.ng', crypt('Vendor#2026', gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Demo Vendor","role":"vendor"}'::jsonb,
      now(), now(), '', '', '', ''
    );
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_uid, v_uid::text,
      jsonb_build_object('sub', v_uid::text, 'email', 'vendor@zenstores.ng', 'email_verified', true),
      'email', now(), now(), now());
    update public.profiles set role = 'vendor', full_name = 'Demo Vendor' where id = v_uid;
  end if;
end $$;

-- attach the demo catalogue to the demo vendor
update public.products p
   set vendor_id = (select id from public.profiles where email = 'vendor@zenstores.ng')
 where p.is_demo and p.vendor_id is null;
