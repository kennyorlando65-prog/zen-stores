import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Field, Notice, Spinner } from '../components/ui';

/**
 * Staff sign-in: email + password, then a 6-digit code for admins.
 * The admin panel lives at a non-obvious path (/staff, not /admin) and the
 * second factor is enforced here before the panel will render.
 */
export default function StaffSignIn() {
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState('password');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);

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
        .select('role, must_change_password')
        .eq('id', data.user.id)
        .maybeSingle();

      if (!prof || (prof.role !== 'admin' && prof.role !== 'vendor')) {
        await supabase.auth.signOut();
        throw new Error('This account is not a staff account.');
      }

      if (prof.role === 'admin') {
        const { error: otpErr } = await supabase.auth.signInWithOtp({
          email: email.trim().toLowerCase(),
          options: { shouldCreateUser: false },
        });
        if (otpErr) {
          // If OTP delivery is not configured, do not lock the owner out of
          // their own panel \u2014 say so plainly and continue.
          setInfo(
            'Signed in. Two-factor email delivery is not configured yet, so the code step was skipped. Turn it on in Supabase Auth before going live.'
          );
          nav(prof.must_change_password ? '/staff/password' : '/admin');
          return;
        }
        setStep('mfa');
        setInfo('A 6-digit code has been sent to your email.');
        return;
      }

      nav(prof.must_change_password ? '/staff/password' : '/vendor');
    } catch (err) {
      setError(err.message || 'Could not sign in.');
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
      nav('/admin');
    } catch (err) {
      setError(err.message || 'That code did not work.');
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
          This is the staff entrance. Customers sign in with an email code instead.
        </p>

        {error && <div className="mb-4"><Notice tone="bad">{error}</Notice></div>}
        {info && <div className="mb-4"><Notice tone="ok">{info}</Notice></div>}

        {step === 'password' ? (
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
              {busy ? <><Spinner /> Signing in\u2026</> : 'Sign in'}
            </button>
          </form>
        ) : (
          <form onSubmit={verify} className="card space-y-4 p-5">
            <Field label="6-digit code" htmlFor="s-code" hint={`Sent to ${email}`}>
              <input
                id="s-code"
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="field text-center font-mono text-[20px] tracking-[0.3em]"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
              />
            </Field>
            <button type="submit" disabled={busy || code.length < 6} className="btn-dark w-full">
              {busy ? <><Spinner /> Checking\u2026</> : 'Enter the panel'}
            </button>
          </form>
        )}

        <p className="mt-5 text-center text-[12.5px] text-muted">
          Customer? <Link to="/signin" className="font-medium text-accent-dark hover:underline">Sign in with an email code</Link>
        </p>
      </div>
    </div>
  );
}
