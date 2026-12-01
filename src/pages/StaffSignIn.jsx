import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Field, Notice, Spinner } from '../components/ui';

/**
 * The single staff entrance. Admin and vendor both sign in here; the role on
 * the profile decides where they land. There is no second factor — the email
 * OTP flow was removed when the site moved to email + password.
 *
 * A 'pending' vendor is refused with a clear message rather than being let
 * into a dashboard the RLS policies would then deny.
 */
export default function StaffSignIn() {
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const signIn = async (e) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { data, error: err } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (err) throw err;

      const { data: prof } = await supabase
        .from('profiles')
        .select('role, must_change_password, is_active')
        .eq('id', data.user.id)
        .maybeSingle();

      if (!prof || (prof.role !== 'admin' && prof.role !== 'vendor')) {
        await supabase.auth.signOut();
        if (prof?.role === 'pending') {
          throw new Error(
            'Your vendor application is still waiting for approval. An admin will approve it before you can sign in.'
          );
        }
        throw new Error('This account is not a staff account.');
      }

      if (prof.is_active === false) {
        await supabase.auth.signOut();
        throw new Error('This account has been disabled. Contact the store owner.');
      }

      if (prof.must_change_password) {
        nav('/staff/password');
        return;
      }

      nav(prof.role === 'admin' ? '/admin' : '/vendor');
    } catch (err) {
      setError(
        err.message?.includes('Invalid login credentials')
          ? 'That email and password do not match an account.'
          : err.message || 'Could not sign in.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="shell py-12 sm:py-16">
      <div className="mx-auto max-w-md">
        <p className="eyebrow mb-2">Staff</p>
        <h1 className="h2 mb-2">Admin & vendor sign-in</h1>
        <p className="mb-6 text-sm leading-relaxed text-muted">
          This is the staff entrance. Customers sign in from the shop.
        </p>

        {error && <div className="mb-4"><Notice tone="bad">{error}</Notice></div>}

        <form onSubmit={signIn} className="card space-y-4 p-5">
          <Field label="Email" htmlFor="s-email">
            <input
              id="s-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field"
              autoComplete="username"
            />
          </Field>
          <Field label="Password" htmlFor="s-pass">
            <input
              id="s-pass"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="field"
              autoComplete="current-password"
            />
          </Field>
          <button type="submit" disabled={busy} className="btn-dark w-full">
            {busy ? <><Spinner /> Signing in…</> : 'Sign in'}
          </button>
        </form>

        <div className="mt-5 flex flex-col items-center gap-2 text-center text-[12.5px] text-muted">
          <p>
            Want to sell on Zen Stores?{' '}
            <Link to="/vendor/signup" className="font-medium text-accent-dark hover:underline">
              Apply as a vendor
            </Link>
          </p>
          <p>
            <Link to="/forgot-password" className="font-medium text-accent-dark hover:underline">
              Forgot your password?
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
