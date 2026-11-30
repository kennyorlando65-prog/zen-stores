// Supabase Edge Function: admin-create-user
//
// Creates a vendor (or staff) account with the service role key, which must
// never be shipped to the browser. Only an existing admin may call it.
//
// Deploy: supabase functions deploy admin-create-user

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader) return json({ error: 'Not signed in' }, 401);

    const admin = createClient(
      Deno.env.get('SUPABASE_URL'),
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    );

    // Verify the caller is an admin, using their own token.
    const userClient = createClient(
      Deno.env.get('SUPABASE_URL'),
      Deno.env.get('SUPABASE_ANON_KEY'),
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: authData, error: authErr } = await userClient.auth.getUser();
    if (authErr || !authData?.user) return json({ error: 'Not signed in' }, 401);

    const { data: caller } = await admin
      .from('profiles')
      .select('role')
      .eq('id', authData.user.id)
      .maybeSingle();

    if (caller?.role !== 'admin') return json({ error: 'Admins only' }, 403);

    const { email, password, full_name, role } = await req.json();
    if (!email || !password) return json({ error: 'email and password are required' }, 400);
    if (String(password).length < 10) {
      return json({ error: 'Password must be at least 10 characters' }, 400);
    }
    const safeRole = role === 'admin' ? 'admin' : 'vendor';

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: String(email).toLowerCase().trim(),
      password,
      email_confirm: true,
      user_metadata: { full_name: full_name || '', role: safeRole },
    });

    if (createErr) return json({ error: createErr.message }, 400);

    // The signup trigger creates the profile; make sure the role and the
    // first-login flag are right.
    await admin
      .from('profiles')
      .update({
        role: safeRole,
        full_name: full_name || '',
        must_change_password: true,
      })
      .eq('id', created.user.id);

    return json({ ok: true, user_id: created.user.id, email: created.user.email });
  } catch (err) {
    return json({ error: String(err?.message || err) }, 500);
  }
});
