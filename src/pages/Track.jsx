import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Field, Notice, Spinner } from '../components/ui';

/**
 * Public tracking lookup. A customer types their reference code and the email
 * they used. Both must match \u2014 there is no public link that exposes names and
 * addresses to anyone who guesses a code.
 */
export default function Track() {
  const nav = useNavigate();
  const [ref, setRef] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { data, error: err } = await supabase.rpc('get_order', {
        p_reference: ref.trim().toUpperCase(),
        p_email: email.trim().toLowerCase(),
      });

      if (err) throw err;
      if (!data?.order) throw new Error('No order matches that reference and email.');

      try {
        sessionStorage.setItem(`zen.order.${data.order.reference}`, email.trim().toLowerCase());
      } catch {
        /* storage blocked */
      }
      nav(`/order/${data.order.reference}`);
    } catch (err) {
      setError(err.message || 'Could not find that order.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="shell py-12 sm:py-16">
      <div className="mx-auto max-w-md">
        <p className="eyebrow mb-2">Track</p>
        <h1 className="h2 mb-2">Where is my order?</h1>
        <p className="mb-6 text-sm leading-relaxed text-muted">
          Enter your reference code and the email you used at checkout. Both have to match \u2014 we do
          not put names and addresses behind a guessable link.
        </p>

        {error && <div className="mb-4"><Notice tone="bad">{error}</Notice></div>}

        <form onSubmit={submit} className="card space-y-4 p-5">
          <Field label="Reference code" htmlFor="ref" hint="Looks like ZS-7K4M2P.">
            <input
              id="ref"
              required
              value={ref}
              onChange={(e) => setRef(e.target.value.toUpperCase())}
              className="field font-mono uppercase tracking-wider"
              placeholder="ZS-XXXXXX"
              autoComplete="off"
            />
          </Field>
          <Field label="Email used at checkout" htmlFor="t-email">
            <input
              id="t-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field"
              autoComplete="email"
            />
          </Field>
          <button type="submit" disabled={busy} className="btn-primary w-full">
            {busy ? <><Spinner /> Looking\u2026</> : 'Find my order'}
          </button>
        </form>

        <p className="mt-5 text-center text-[12.5px] text-muted">
          Signed in? <Link to="/account" className="font-medium text-accent-dark hover:underline">See all your orders</Link>
        </p>
      </div>
    </div>
  );
}
