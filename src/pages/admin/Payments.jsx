import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { naira, ORDER_STATUS_LABEL } from '../../lib/pricing';
import { Badge, Spinner, Empty, Notice, Field, Tabs } from '../../components/ui';
import { logAction } from './log';

/**
 * Payment review. The admin opens OPay, finds the transfer, and matches it here.
 * Reference + amount is the deciding check; the sender name is secondary and can
 * be recorded as a third party.
 */
export default function Payments({ onChanged }) {
  const [tab, setTab] = useState('review');
  const [pending, setPending] = useState([]);
  const [unmatched, setUnmatched] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    const [p, u] = await Promise.all([
      supabase
        .from('orders')
        .select('*')
        .in('status', ['awaiting_payment', 'part_payment'])
        .order('created_at', { ascending: true }),
      supabase
        .from('payments')
        .select('*')
        .eq('status', 'unmatched')
        .order('created_at', { ascending: false }),
    ]);
    if (p.error) setError(p.error.message);
    setPending(p.data || []);
    setUnmatched(u.data || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const approve = async (order, senderName, thirdParty, realSender) => {
    setBusy(true);
    setError(null);
    try {
      const { error: e } = await supabase
        .from('orders')
        .update({
          status: 'paid',
          payment_status: 'paid',
          updated_at: new Date().toISOString(),
        })
        .eq('id', order.id);
      if (e) throw e;

      await supabase.from('payments').insert({
        order_id: order.id,
        reference: order.reference,
        amount: order.total,
        sender_name: senderName || null,
        third_party: Boolean(thirdParty),
        real_sender_name: thirdParty ? realSender || null : null,
        status: 'matched',
      });

      await supabase.from('email_log').insert({
        to_email: order.email,
        subject: `Payment received \u2014 ${order.reference}`,
        kind: 'paid',
        order_id: order.id,
        status: 'queued',
        body: `We have matched your payment of ${naira(order.total)} to order ${order.reference}. We will buy your item on the next purchasing run.`,
      });

      await logAction('Approved payment', 'order', order.id, {
        reference: order.reference,
        amount: order.total,
        third_party: Boolean(thirdParty),
      });

      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message || 'Could not approve the payment.');
    } finally {
      setBusy(false);
    }
  };

  const markPart = async (order) => {
    setBusy(true);
    try {
      await supabase
        .from('orders')
        .update({ status: 'part_payment', payment_status: 'part_paid' })
        .eq('id', order.id);
      await logAction('Marked part payment', 'order', order.id, { reference: order.reference });
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const addUnmatched = async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    try {
      await supabase.from('payments').insert({
        amount: Number(f.get('amount')) || 0,
        sender_name: f.get('sender') || null,
        note: f.get('note') || null,
        status: 'unmatched',
      });
      e.currentTarget.reset();
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="grid place-items-center py-16">
        <Spinner className="h-6 w-6 text-muted" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4">
        <Tabs
          tabs={[
            { value: 'review', label: 'To review', count: pending.length || undefined },
            { value: 'unmatched', label: 'Unmatched', count: unmatched.length || undefined },
          ]}
          value={tab}
          onChange={setTab}
        />
      </div>

      {error && <div className="mb-3"><Notice tone="bad">{error}</Notice></div>}

      {tab === 'review' && (
        <>
          <div className="mb-4">
            <Notice tone="neutral">
              Open OPay, find the transfer, and check the reference and the amount. Reference plus
              amount is the deciding check \u2014 the sender name is secondary.
            </Notice>
          </div>

          {pending.length === 0 ? (
            <Empty title="Nothing to review" body="Orders waiting for a payment match show up here." />
          ) : (
            <div className="space-y-2.5">
              {pending.map((o) => (
                <ReviewRow key={o.id} order={o} busy={busy} onApprove={approve} onPart={markPart} />
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'unmatched' && (
        <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
          <div>
            {unmatched.length === 0 ? (
              <Empty
                title="No unmatched payments"
                body="Money that arrives without a reference is recorded here so it can be attached to an order later."
              />
            ) : (
              <div className="space-y-2.5">
                {unmatched.map((p) => (
                  <div key={p.id} className="card flex flex-wrap items-center justify-between gap-3 p-3.5">
                    <div>
                      <p className="tnum text-[13.5px] font-semibold">{naira(p.amount)}</p>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {p.sender_name || 'Unknown sender'} \u00b7{' '}
                        {new Date(p.created_at).toLocaleDateString('en-NG', {
                          day: 'numeric',
                          month: 'short',
                        })}
                      </p>
                      {p.note && <p className="text-[11.5px] text-muted">{p.note}</p>}
                    </div>
                    <Badge tone="warn">Unmatched</Badge>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={addUnmatched} className="card h-fit space-y-3 p-4">
            <p className="text-[13px] font-semibold">Record an unmatched payment</p>
            <Field label="Amount (\u20a6)" htmlFor="u-amount">
              <input id="u-amount" name="amount" type="number" min="0" required className="field" />
            </Field>
            <Field label="Sender name" htmlFor="u-sender">
              <input id="u-sender" name="sender" className="field" />
            </Field>
            <Field label="Note" htmlFor="u-note">
              <input id="u-note" name="note" className="field" placeholder="Narration, date, anything useful" />
            </Field>
            <button type="submit" disabled={busy} className="btn-dark btn-sm w-full">
              Save
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

function ReviewRow({ order, busy, onApprove, onPart }) {
  const [sender, setSender] = useState('');
  const [thirdParty, setThirdParty] = useState(false);
  const [realSender, setRealSender] = useState('');

  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[13px] font-semibold">{order.reference}</p>
          <p className="mt-0.5 text-[12px] text-muted">
            {order.full_name} \u00b7 {order.email}
          </p>
          <p className="text-[11.5px] text-muted">
            Placed{' '}
            {new Date(order.created_at).toLocaleString('en-NG', {
              day: 'numeric',
              month: 'short',
              hour: 'numeric',
              minute: '2-digit',
            })}
          </p>
        </div>
        <div className="text-right">
          <p className="tnum text-[16px] font-semibold">{naira(order.total)}</p>
          <Badge tone={order.status === 'part_payment' ? 'warn' : 'neutral'}>
            {ORDER_STATUS_LABEL[order.status]}
          </Badge>
        </div>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <Field label="Sender name in OPay" htmlFor={`s-${order.id}`}>
          <input
            id={`s-${order.id}`}
            value={sender}
            onChange={(e) => setSender(e.target.value)}
            className="field"
            placeholder="As it appears in OPay"
          />
        </Field>
        <div className="flex items-end pb-2.5">
          <label className="flex items-center gap-2 text-[12.5px]">
            <input
              type="checkbox"
              checked={thirdParty}
              onChange={(e) => setThirdParty(e.target.checked)}
              className="h-4 w-4 rounded border-line"
            />
            Paid by a third party
          </label>
        </div>
        {thirdParty && (
          <Field label="Real sender name" htmlFor={`r-${order.id}`}>
            <input
              id={`r-${order.id}`}
              value={realSender}
              onChange={(e) => setRealSender(e.target.value)}
              className="field"
            />
          </Field>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => onApprove(order, sender, thirdParty, realSender)}
          className="btn-primary btn-sm"
        >
          Approve payment
        </button>
        <button type="button" disabled={busy} onClick={() => onPart(order)} className="btn-ghost btn-sm">
          Mark part payment
        </button>
      </div>
    </div>
  );
}
