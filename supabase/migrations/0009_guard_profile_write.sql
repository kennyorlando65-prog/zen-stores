-- ============================================================
-- 0009 — close the profiles privilege escalation
--
-- THE BUG
-- -------
-- 0001 created this policy:
--
--   create policy profiles_self_update on public.profiles for update
--     using (id = auth.uid() or public.is_admin())
--     with check (id = auth.uid() or public.is_admin());
--
-- That lets a signed-in user update their own row with no column
-- restriction. `role` is a column on that row, so any customer could
-- send:
--
--   PATCH /rest/v1/profiles?id=eq.<their own id>
--   { "role": "admin" }
--
-- The `with check` still passes because the row still satisfies
-- `id = auth.uid()`. public.is_admin() then returns true for them and
-- every admin policy in the database opens. One request takes over the
-- store: every price, every customer address, every order.
--
-- 0004 fixed exactly this class of bug for `products` with
-- guard_product_write. The same guard was never added to `profiles`.
--
-- A SECOND PATH, ALSO CLOSED HERE
-- -------------------------------
-- handle_new_user() (0001) reads the role straight out of the signup
-- metadata:
--
--   coalesce((new.raw_user_meta_data->>'role')::user_role, 'customer')
--
-- The anon key is public, so anyone can POST /auth/v1/signup with
--   { "data": { "role": "admin" } }
-- and the trigger writes role = 'admin' on the new profile. The app's
-- own signup form only sends full_name, but the API does not care what
-- the form sends. This is the same escalation by a different door, so
-- it is fixed in the same migration.
--
-- WHAT THIS MIGRATION DOES
-- ------------------------
-- 1. guard_profile_write: a BEFORE INSERT OR UPDATE trigger that
--    refuses any change to role, is_active or referral_code unless the
--    caller is an admin. A user may still edit their own name and phone.
-- 2. handle_new_user: no longer trusts signup metadata for the role.
--    New accounts are always 'customer'. Staff and vendor accounts are
--    created by the admin-create-user edge function, which runs with the
--    service role and sets the role explicitly after the trigger fires.
-- 3. A note on why there is NO column-level grant (see the end of this
--    file): it was tried and reverted, because it also blocked admins.
--
-- The trigger is the guard.
-- ============================================================

-- ---------- 1. the guard ----------

create or replace function public.guard_profile_write() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Admins may do anything, including promoting another user.
  if public.is_admin() then
    return new;
  end if;

  -- The service role (edge functions, migrations, seed) has no JWT and
  -- therefore no auth.uid(). It must be allowed through, otherwise
  -- admin-create-user could not set a role at all. auth.uid() is null
  -- for service-role calls and for direct psql/migration runs.
  if auth.uid() is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- A user creating their own profile row may only ever be a customer.
    -- (handle_new_user normally does this insert as definer, but a
    --  direct insert is possible and must not be a way in.)
    if new.role is distinct from 'customer'::public.user_role then
      raise exception 'A new account cannot choose its own role.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  -- UPDATE: the privileged columns belong to the admin.
  if new.role is distinct from old.role then
    raise exception 'Only an admin can change a role.'
      using errcode = '42501';
  end if;

  if new.is_active is distinct from old.is_active then
    raise exception 'Only an admin can enable or disable an account.'
      using errcode = '42501';
  end if;

  if new.referral_code is distinct from old.referral_code then
    raise exception 'A referral code cannot be changed.'
      using errcode = '42501';
  end if;

  -- must_change_password is set by the admin when issuing a temporary
  -- password; a user clearing it themselves would skip the prompt.
  if new.must_change_password is distinct from old.must_change_password
     and new.must_change_password = false then
    raise exception 'Only an admin can clear the password-change flag.'
      using errcode = '42501';
  end if;

  return new;
end $$;

drop trigger if exists profiles_guard_write on public.profiles;
create trigger profiles_guard_write
  before insert or update on public.profiles
  for each row execute function public.guard_profile_write();

comment on function public.guard_profile_write() is
  'Blocks a non-admin from changing role, is_active, referral_code or clearing must_change_password on a profile. Mirrors guard_product_write from 0004.';

-- ---------- 2. stop trusting signup metadata for the role ----------

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, phone, role, referral_code)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(new.raw_user_meta_data->>'phone', ''),
    -- Always a customer. The role is never read from client-supplied
    -- metadata: the anon key is public, so that field is attacker
    -- controlled. admin-create-user sets staff/vendor roles afterwards
    -- with the service role.
    'customer'::public.user_role,
    'Z' || upper(substr(replace(new.id::text,'-',''), 1, 7))
  )
  on conflict (id) do nothing;
  return new;
end $$;

comment on function public.handle_new_user() is
  'Creates the profile row on signup. Always role=customer; never reads role from raw_user_meta_data (0009).';

-- ---------- 3. why there is no column-level grant here ----------
-- The obvious belt-and-braces move is:
--
--   revoke update on public.profiles from authenticated;
--   grant update (full_name, phone) on public.profiles to authenticated;
--
-- It was tried and reverted. In Supabase an admin connects as the same
-- `authenticated` role a customer does, so a column grant cannot tell
-- them apart: it blocked the admin from changing a role too, which
-- breaks the Vendors tab and admin-create-user. The trigger above is
-- the correct guard because it can read is_admin(); a grant cannot.
--
-- Verified by test 5 in supabase/tests/10_guard_profile_write.sql,
-- which asserts an admin CAN still change a role.
