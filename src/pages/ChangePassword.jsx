import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth-context';
import { Field, Notice, Spinner } from '../components/ui';

export default function ChangePassword() {
  const nav = useNavigate();
  const { profile, isAdmin, isVendor, refreshProfile } = useAuth();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    if (pw.length < 10) {
      setError('Use at least 10 characters.');
      return;
    }
    if (pw !== pw2) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const { error: err } = await supabase.auth.updateUser({ password: pw });
      if (err) throw err;
      await supabase.from('profiles').update({ must_change_password: false }).eq('id', profile.id);
      await refreshProfile();
      nav(isAdmin ? '/admin' : isVendor ? '/vendor' : '/account');
    } catch (err) {
      setError(err.message || 'Could not change the password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="shell py-12 sm:py-16">
      <div className="mx-auto max-w-md">
        <p className="eyebrow mb-2">First sign-in</p>
        <h1 className="h2 mb-2">Set your own password</h1>
        <p className="mb-6 text-sm leading-relaxed text-muted">
          This account was created with a temporary password. Choose a new one now \u2014 the old one
          stops working immediately.
        </p>

        {error && <div className="mb-4"><Notice tone="bad">{error}</Notice></div>}

        <form onSubmit={submit} className="card space-y-4 p-5">
          <Field label="New password" htmlFor="pw" hint="At least 10 characters.">
            <input
              id="pw"
              type="password"
              required
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              className="field"
              autoComplete="new-password"
            />
          </Field>
          <Field label="Repeat password" htmlFor="pw2">
            <input
              id="pw2"
              type="password"
              required
              value={pw2}
              onChange={(e) => setPw2(e.target.value)}
              className="field"
              autoComplete="new-password"
            />
          </Field>
          <button type="submit" disabled={busy} className="btn-dark w-full">
            {busy ? <><Spinner /> Saving\u2026</> : 'Save and continue'}
          </button>
        </form>
      </div>
    </div>
  );
}
