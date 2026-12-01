import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { naira } from '../../lib/pricing';
import { Spinner, Notice, Field, Badge, Empty } from '../../components/ui';
import { logAction } from './log';

export default function Vendors() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(null);

  const load = async () => {
    setLoading(true);
    const { data, error: e } = await supabase
      .from('profiles')
      .select('*')
      .in('role', ['vendor', 'admin', 'pending'])
      .order('created_at');
    if (e) setError(e.message);
    setRows(data || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const invite = async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get('email') || '').trim().toLowerCase();
    const name = String(f.get('name') || '').trim();
    const password = String(f.get('password') || '');
    if (!email || password.length < 10) {
      setError('Give an email and a password of at least 10 characters.');
      return;
    }
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      // Create the account through the admin edge function so the service role
      // key never reaches the browser.
      const { data, error: fnErr } = await supabase.functions.invoke('admin-create-user', {
        body: { email, password, full_name: name, role: 'vendor' },
      });
      if (fnErr) throw new Error(fnErr.message || 'The admin function is not deployed yet.');
      if (data?.error) throw new Error(data.error);

      await logAction('Created vendor account', 'profile', data?.user_id, { email });
      setOk(`Vendor account created for ${email}. Share the password with them directly.`);
      e.currentTarget.reset();
      await load();
    } catch (err) {
      setError(
        err.message?.includes('not deployed')
          ? 'Deploy the admin-create-user edge function first (see README), then try again.'
          : err.message
      );
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (p) => {
    setBusy(true);
    try {
      await supabase.from('profiles').update({ is_active: !p.is_active }).eq('id', p.id);
      await logAction(p.is_active ? 'Deactivated account' : 'Reactivated account', 'profile', p.id, {
        email: p.email,
      });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  // Approve a self-signed-up vendor: pending -> vendor. Only an admin can do
  // this; the guard_profile_write trigger lets admins through and blocks
  // everyone else from touching the role column.
  const approve = async (p) => {
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const { error: e } = await supabase
        .from('profiles')
        .update({ role: 'vendor', is_active: true })
        .eq('id', p.id);
      if (e) throw e;
      await logAction('Approved vendor application', 'profile', p.id, { email: p.email });
      setOk(`${p.full_name || p.email} is now an approved vendor.`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const reject = async (p) => {
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const { error: e } = await supabase
        .from('profiles')
        .update({ is_active: false })
        .eq('id', p.id);
      if (e) throw e;
      await logAction('Rejected vendor application', 'profile', p.id, { email: p.email });
      setOk(`${p.full_name || p.email} was rejected and cannot sign in.`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="grid place-items-center py-16">
        <Spinner className="h-6 w-6 text-muted" />
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div>
        {error && <div className="mb-3"><Notice tone="bad">{error}</Notice></div>}
        {ok && <div className="mb-3"><Notice tone="ok">{ok}</Notice></div>}

        {rows.length === 0 ? (
          <Empty title="No staff accounts" body="Create a vendor account to let someone upload products." />
        ) : (
          <div className="space-y-2.5">
            {rows.map((p) => (
              <div key={p.id} className="card flex flex-wrap items-center justify-between gap-3 p-3.5">
                <div>
                  <p className="text-[13.5px] font-medium">{p.full_name || p.email}</p>
                  <p className="mt-0.5 text-[11.5px] text-muted">{p.email}</p>
                  {p.referral_code && (
                    <p className="mt-0.5 font-mono text-[11px] text-muted">{p.referral_code}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={p.role === 'admin' ? 'accent' : p.role === 'pending' ? 'warn' : 'neutral'}>
                    {p.role === 'pending' ? 'Pending approval' : p.role}
                  </Badge>
                  <Badge tone={p.is_active ? 'ok' : 'bad'}>{p.is_active ? 'Active' : 'Disabled'}</Badge>
                  {p.role === 'pending' && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => approve(p)}
                        className="btn-dark btn-sm"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => reject(p)}
                        className="btn-quiet btn-sm"
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {p.role !== 'admin' && p.role !== 'pending' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => toggleActive(p)}
                      className="btn-quiet btn-sm"
                    >
                      {p.is_active ? 'Disable' : 'Enable'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <form onSubmit={invite} className="card h-fit space-y-3 p-4">
        <div>
          <p className="text-[13px] font-semibold">Add a vendor</p>
          <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
            They get their own dashboard and see only their own products and orders. They are
            prompted to change the password on first sign-in.
          </p>
        </div>
        <Field label="Name" htmlFor="v-name">
          <input id="v-name" name="name" className="field" />
        </Field>
        <Field label="Email" htmlFor="v-email">
          <input id="v-email" name="email" type="email" required className="field" />
        </Field>
        <Field label="Temporary password" htmlFor="v-pass" hint="At least 10 characters.">
          <input id="v-pass" name="password" type="text" required minLength={10} className="field font-mono" />
        </Field>
        <button type="submit" disabled={busy} className="btn-dark btn-sm w-full">
          {busy ? <><Spinner /> Creating…</> : 'Create vendor account'}
        </button>
      </form>
    </div>
  );
}
