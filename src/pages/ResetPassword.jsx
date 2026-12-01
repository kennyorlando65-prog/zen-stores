import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Field, Notice, Spinner } from '../components/ui';

/**
 * Reset password: the landing page for the recovery link.
 *
 * Supabase puts a recovery token in the URL fragment; the client library
 * (detectSessionInUrl) exchanges it for a short-lived session, which is what
 * lets updateUser({ password }) succeed here.
 */
export default function ResetPassword() {
  const nav = useNavigate();
  const [ready, setReady] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let alive = true;

    // The recovery link may still be being exchanged when this mounts, so
    // listen for the auth event as well as checking the current session.
    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setHasSession(Boolean(data.session));
      setReady(true);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (!alive) return;
      if (event === 'PASSWORD_RECOVERY' || s) {
        setHasSession(true);
        setReady(true);
      }
    });

    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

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
      setDone(true);
      setTimeout(() => nav('/account'), 1800);
    } catch (err) {
      setError(err.message || 'Could not set the new password.');
    } finally {
      setBusy(false);
    }
  };

  if (!ready) {
    return (
      <div className="shell grid min-h-[50vh] place-items-center">
        <Spinner className="h-6 w-6 text-muted" />
      </div>
    );
  }

  return (
    <div className="shell py-12 sm:py-16">
      <div className="mx-auto max-w-md">
        <p className="eyebrow mb-2">Password help</p>
        <h1 className="h2 mb-2">Choose a new password</h1>

        {!hasSession ? (
          <div className="card space-y-4 p-5">
            <Notice tone="bad" title="This link is not valid">
              The reset link has expired or was already used. Request a fresh one and try again.
            </Notice>
            <Link to="/forgot-password" className="btn-primary w-full">Request a new link</Link>
          </div>
        ) : done ? (
          <div className="card space-y-4 p-5">
            <Notice tone="ok" title="Password updated">
              You are signed in with the new password. Taking you to your account…
            </Notice>
            <Link to="/account" className="btn-ghost w-full">Go to my account</Link>
          </div>
        ) : (
          <>
            <p className="mb-6 text-sm leading-relaxed text-muted">
              Pick something you have not used before. At least 10 characters.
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
              <button type="submit" disabled={busy} className="btn-primary w-full">
                {busy ? <><Spinner /> Saving…</> : 'Save new password'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
