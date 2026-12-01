import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth-context';
import { Field, Notice, Spinner } from '../components/ui';

/**
 * Customer sign-in: email + password.
 *
 * There is no email confirmation step — Supabase is configured with
 * mailer_autoconfirm, so a new account is usable the moment it is created.
 * A forgotten password is recovered through /forgot-password.
 */
export default function SignIn() {
  const nav = useNavigate();
  const { user } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (user) {
    return (
      <div className="shell py-16">
        <div className="card mx-auto max-w-md p-6 text-center">
          <p className="h3 mb-2">You are signed in</p>
          <p className="mb-4 text-sm text-muted">{user.email}</p>
          <div className="flex justify-center gap-2">
            <Link to="/account" className="btn-primary btn-sm">My account</Link>
            <Link to="/" className="btn-ghost btn-sm">Back to shop</Link>
          </div>
        </div>
      </div>
    );
  }

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { data, error: err } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (err) throw err;

      // A vendor who signed up but has not been approved yet must not be
      // treated as a live account. Tell them plainly instead of letting them
      // wander into a customer view with no explanation.
      const { data: prof } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', data.user.id)
        .maybeSingle();

      if (prof?.role === 'pending') {
        await supabase.auth.signOut();
        throw new Error(
          'Your vendor application is still waiting for approval. You will be able to sign in once an admin approves it.'
        );
      }

      nav('/account');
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
        <p className="eyebrow mb-2">Sign in</p>
        <h1 className="h2 mb-2">Your orders, in one place</h1>
        <p className="mb-6 text-sm leading-relaxed text-muted">
          Use the same email you gave at checkout and your orders appear automatically.
        </p>

        {error && (
          <div className="mb-4">
            <Notice tone="bad">{error}</Notice>
          </div>
        )}

        <form onSubmit={submit} className="card space-y-4 p-5">
          <Field label="Email address" htmlFor="email">
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field"
              autoComplete="email"
              placeholder="you@email.com"
            />
          </Field>
          <Field label="Password" htmlFor="password">
            <input
              id="password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="field"
              autoComplete="current-password"
            />
          </Field>
          <button type="submit" disabled={busy} className="btn-primary w-full">
            {busy ? <><Spinner /> Signing in…</> : 'Sign in'}
          </button>
        </form>

        <div className="mt-5 flex flex-col items-center gap-2 text-center text-[12.5px] text-muted">
          <p>
            New here?{' '}
            <Link to="/signup" className="font-medium text-accent-dark hover:underline">
              Create an account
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
