import { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Field, Notice, Spinner } from '../components/ui';

/**
 * Forgot password: asks Supabase to send a recovery link.
 *
 * The link points at /reset-password on the current origin, which is why
 * site_url and uri_allow_list must list the production domain — otherwise
 * Supabase falls back to localhost and the link is dead.
 */
export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { error: err } = await supabase.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        { redirectTo: `${window.location.origin}/reset-password` }
      );
      if (err) throw err;
      setSent(true);
    } catch (err) {
      setError(
        err.message?.includes('rate limit')
          ? 'Too many requests. Wait a few minutes and try again.'
          : err.message || 'Could not send the reset link.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="shell py-12 sm:py-16">
      <div className="mx-auto max-w-md">
        <p className="eyebrow mb-2">Password help</p>
        <h1 className="h2 mb-2">Reset your password</h1>
        <p className="mb-6 text-sm leading-relaxed text-muted">
          Enter the email on your account and we will send a link to choose a new password.
        </p>

        {error && <div className="mb-4"><Notice tone="bad">{error}</Notice></div>}

        {sent ? (
          <div className="card space-y-4 p-5">
            <Notice tone="ok" title="Check your email">
              If an account exists for {email}, a reset link is on its way. It expires in an hour.
            </Notice>
            <Link to="/signin" className="btn-ghost w-full">Back to sign in</Link>
          </div>
        ) : (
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
            <button type="submit" disabled={busy} className="btn-primary w-full">
              {busy ? <><Spinner /> Sending…</> : 'Send reset link'}
            </button>
          </form>
        )}

        <p className="mt-5 text-center text-[12.5px] text-muted">
          <Link to="/signin" className="font-medium text-accent-dark hover:underline">
            Back to sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
