import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth-context';
import { Field, Notice, Spinner } from '../components/ui';

/**
 * Customer sign-in: email + a 6-digit code sent to that email. No password.
 * Falls back to a clear message when email delivery is not configured yet.
 */
export default function SignIn() {
  const nav = useNavigate();
  const { user } = useAuth();
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);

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

  const sendCode = async (e) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const { error: err } = await supabase.auth.signInWithOtp({
        email: email.trim().toLowerCase(),
        options: { shouldCreateUser: true },
      });
      if (err) throw err;
      setStep('code');
      setInfo('If that address is valid, a 6-digit code is on its way. It expires in an hour.');
    } catch (err) {
      setError(
        err.message?.includes('rate limit')
          ? 'Too many attempts. Wait a minute and try again.'
          : err.message || 'Could not send the code.'
      );
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { error: err } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: code.trim(),
        type: 'email',
      });
      if (err) throw err;
      nav('/account');
    } catch (err) {
      setError(err.message || 'That code did not work. Check it and try again.');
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
          We send a 6-digit code to your email \u2014 no password to remember. Use the same email you
          gave at checkout and your orders appear automatically.
        </p>

        {error && (
          <div className="mb-4">
            <Notice tone="bad">{error}</Notice>
          </div>
        )}
        {info && (
          <div className="mb-4">
            <Notice tone="ok">{info}</Notice>
          </div>
        )}

        {step === 'email' ? (
          <form onSubmit={sendCode} className="card space-y-4 p-5">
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
              {busy ? <><Spinner /> Sending\u2026</> : 'Send me a code'}
            </button>
          </form>
        ) : (
          <form onSubmit={verify} className="card space-y-4 p-5">
            <Field label="6-digit code" htmlFor="code" hint={`Sent to ${email}`}>
              <input
                id="code"
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="field text-center font-mono text-[20px] tracking-[0.3em]"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
              />
            </Field>
            <button type="submit" disabled={busy || code.length < 6} className="btn-primary w-full">
              {busy ? <><Spinner /> Checking\u2026</> : 'Sign in'}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep('email');
                setCode('');
                setInfo(null);
              }}
              className="btn-quiet w-full"
            >
              Use a different email
            </button>
          </form>
        )}

        <p className="mt-5 text-center text-[12.5px] text-muted">
          Staff? <Link to="/staff" className="font-medium text-accent-dark hover:underline">Admin and vendor sign-in</Link>
        </p>
      </div>
    </div>
  );
}
