import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Field, Notice, Spinner } from '../components/ui';

/**
 * Vendor application: email + password, no confirmation email.
 *
 * The account is created immediately but lands as role 'pending'. The
 * database trigger derives that from the `signup_intent: 'vendor'` marker —
 * the client cannot ask for 'vendor' or 'admin' directly, and a pending
 * account is excluded from every vendor-gated RLS policy until an admin
 * approves it in the Vendors screen.
 */
export default function VendorSignUp() {
  const nav = useNavigate();
  const [form, setForm] = useState({
    businessName: '',
    fullName: '',
    email: '',
    phone: '',
    password: '',
    password2: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [submitted, setSubmitted] = useState(false);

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
          data: {
            full_name: form.fullName.trim() || form.businessName.trim(),
            phone: form.phone.trim(),
            // The ONLY thing the trigger reads. It can only ever produce
            // 'pending' — never 'vendor', never 'admin'.
            signup_intent: 'vendor',
          },
        },
      });
      if (err) throw err;

      // Do not leave a pending vendor holding a live session.
      await supabase.auth.signOut();
      setSubmitted(true);
    } catch (err) {
      setError(
        err.message?.includes('already registered')
          ? 'An account with that email already exists. Try signing in instead.'
          : err.message || 'Could not submit the application.'
      );
    } finally {
      setBusy(false);
    }
  };

  if (submitted) {
    return (
      <div className="shell py-12 sm:py-16">
        <div className="mx-auto max-w-md">
          <p className="eyebrow mb-2">Vendor application</p>
          <h1 className="h2 mb-4">Application received</h1>
          <div className="card space-y-4 p-5">
            <Notice tone="ok" title="Waiting for approval">
              Your vendor account has been created and is waiting for an admin to approve it. You
              will be able to sign in at the staff entrance once it is approved.
            </Notice>
            <Link to="/staff" className="btn-ghost w-full">Go to the staff entrance</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="shell py-12 sm:py-16">
      <div className="mx-auto max-w-md">
        <p className="eyebrow mb-2">Vendor application</p>
        <h1 className="h2 mb-2">Sell on Zen Stores</h1>
        <p className="mb-6 text-sm leading-relaxed text-muted">
          Create your vendor account. An admin reviews every application before it goes live, so
          you will not be able to sign in until yours is approved.
        </p>

        {error && <div className="mb-4"><Notice tone="bad">{error}</Notice></div>}

        <form onSubmit={submit} className="card space-y-4 p-5">
          <Field label="Business name" htmlFor="businessName">
            <input
              id="businessName"
              required
              value={form.businessName}
              onChange={set('businessName')}
              className="field"
              autoComplete="organization"
            />
          </Field>
          <Field label="Your name" htmlFor="fullName">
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
            />
          </Field>
          <Field label="Phone" htmlFor="phone" hint="WhatsApp is how we reach you about orders.">
            <input
              id="phone"
              value={form.phone}
              onChange={set('phone')}
              className="field"
              autoComplete="tel"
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
          <button type="submit" disabled={busy} className="btn-dark w-full">
            {busy ? <><Spinner /> Submitting…</> : 'Apply to sell'}
          </button>
        </form>

        <p className="mt-5 text-center text-[12.5px] text-muted">
          Already approved?{' '}
          <Link to="/staff" className="font-medium text-accent-dark hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
