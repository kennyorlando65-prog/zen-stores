import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Field, Notice, Spinner } from '../components/ui';

/**
 * Customer sign-up: email + password only.
 *
 * No confirmation email is sent — Supabase runs with mailer_autoconfirm, so
 * the account is live immediately and the user is signed straight in.
 *
 * The role is NOT sent from here. The database trigger derives it server-side
 * and always produces 'customer' for this page, so a crafted request cannot
 * create an admin.
 */
export default function SignUp() {
  const nav = useNavigate();
  const [form, setForm] = useState({ fullName: '', email: '', password: '', password2: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError(null);

    if (form.password.length < 10) {
      setError('Use at least 10 characters for your password.');
      return;
    }
    if (form.password !== form.password2) {
      setError('The two passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      const { error: err } = await supabase.auth.signUp({
        email: form.email.trim().toLowerCase(),
        password: form.password,
        options: {
          // Only a display name is sent. No role, no intent marker.
          data: { full_name: form.fullName.trim() },
        },
      });
      if (err) throw err;
      nav('/account');
    } catch (err) {
      setError(
        err.message?.includes('already registered')
          ? 'An account with that email already exists. Try signing in instead.'
          : err.message || 'Could not create the account.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="shell py-12 sm:py-16">
      <div className="mx-auto max-w-md">
        <p className="eyebrow mb-2">Create an account</p>
        <h1 className="h2 mb-2">Track every order</h1>
        <p className="mb-6 text-sm leading-relaxed text-muted">
          An account keeps your orders, receipts and shipment updates in one place. You can still
          check out as a guest.
        </p>

        {error && (
          <div className="mb-4">
            <Notice tone="bad">{error}</Notice>
          </div>
        )}

        <form onSubmit={submit} className="card space-y-4 p-5">
          <Field label="Full name" htmlFor="fullName">
            <input
              id="fullName"
              required
              value={form.fullName}
              onChange={set('fullName')}
              className="field"
              autoComplete="name"
            />
          </Field>
          <Field label="Email address" htmlFor="email">
            <input
              id="email"
              type="email"
              required
              value={form.email}
              onChange={set('email')}
              className="field"
              autoComplete="email"
              placeholder="you@email.com"
            />
          </Field>
          <Field label="Password" htmlFor="password" hint="At least 10 characters.">
            <input
              id="password"
              type="password"
              required
              value={form.password}
              onChange={set('password')}
              className="field"
              autoComplete="new-password"
            />
          </Field>
          <Field label="Repeat password" htmlFor="password2">
            <input
              id="password2"
              type="password"
              required
              value={form.password2}
              onChange={set('password2')}
              className="field"
              autoComplete="new-password"
            />
          </Field>
          <button type="submit" disabled={busy} className="btn-primary w-full">
            {busy ? <><Spinner /> Creating…</> : 'Create account'}
          </button>
        </form>

        <p className="mt-5 text-center text-[12.5px] text-muted">
          Already have an account?{' '}
          <Link to="/signin" className="font-medium text-accent-dark hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
