import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { naira } from '../../lib/pricing';
import { Spinner, Notice, Badge, Empty } from '../../components/ui';
import { logAction } from './log';

/**
 * Data tools: wipe the demo catalogue, and pause live products.
 * A product that has a paid order is never deleted \u2014 only paused.
 */
export default function Danger({ onChanged }) {
  const [demo, setDemo] = useState([]);
  const [live, setLive] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [ok, setOk] = useState(null);
  const [confirm, setConfirm] = useState('');

  const load = async () => {
    setLoading(true);
    const [d, l] = await Promise.all([
      supabase.from('products').select('*').eq('is_demo', true).order('title'),
      supabase.from('products').select('*').eq('status', 'live').order('title'),
    ]);
    setDemo(d.data || []);
    setLive(l.data || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const wipeDemo = async () => {
    if (confirm !== 'WIPE') {
      setError('Type WIPE to confirm.');
      return;
    }
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      // Never delete a product that has a paid order \u2014 pause it instead.
      const { data: paidItems } = await supabase
        .from('order_items')
        .select('product_id, orders!inner(status)')
        .in('orders.status', ['paid', 'purchased', 'in_transit', 'arrived', 'out_for_delivery', 'delivered']);

      const protectedIds = new Set((paidItems || []).map((i) => i.product_id).filter(Boolean));
      const deletable = demo.filter((p) => !protectedIds.has(p.id)).map((p) => p.id);
      const keep = demo.filter((p) => protectedIds.has(p.id)).map((p) => p.id);

      if (keep.length) {
        await supabase.from('products').update({ status: 'paused' }).in('id', keep);
      }
      if (deletable.length) {
        const { error: e } = await supabase.from('products').delete().in('id', deletable);
        if (e) throw e;
      }

      await logAction('Wiped demo products', 'product', null, {
        deleted: deletable.length,
        paused: keep.length,
      });
      setOk(
        `Removed ${deletable.length} demo product${deletable.length === 1 ? '' : 's'}${
          keep.length ? ` and paused ${keep.length} that already had paid orders` : ''
        }.`
      );
      setConfirm('');
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message || 'Could not wipe the demo products.');
    } finally {
      setBusy(false);
    }
  };

  const pause = async (p) => {
    setBusy(true);
    try {
      await supabase.from('products').update({ status: 'paused' }).eq('id', p.id);
      await logAction('Paused product', 'product', p.id, { title: p.title });
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const resume = async (p) => {
    setBusy(true);
    try {
      await supabase
        .from('products')
        .update({ status: p.quantity > 0 ? 'live' : 'sold_out' })
        .eq('id', p.id);
      await logAction('Resumed product', 'product', p.id, { title: p.title });
      await load();
      onChanged?.();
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
    <div className="space-y-4">
      {error && <Notice tone="bad">{error}</Notice>}
      {ok && <Notice tone="ok">{ok}</Notice>}

      <section className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[13px] font-semibold">Demo catalogue</p>
            <p className="mt-1 max-w-xl text-[12px] leading-relaxed text-muted">
              {demo.length} product{demo.length === 1 ? '' : 's'} are marked as demo. Wiping them
              removes the sample catalogue in one go. Anything that already has a paid order is
              paused instead of deleted, so no order loses its product.
            </p>
          </div>
          <Badge tone={demo.length ? 'warn' : 'neutral'}>{demo.length} demo</Badge>
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-2">
          <div>
            <label className="label" htmlFor="wipe">Type WIPE to confirm</label>
            <input
              id="wipe"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value.toUpperCase())}
              className="field w-[160px] font-mono"
              placeholder="WIPE"
            />
          </div>
          <button
            type="button"
            disabled={busy || demo.length === 0}
            onClick={wipeDemo}
            className="btn bg-bad text-white hover:bg-[#9A1D13]"
          >
            {busy ? <><Spinner /> Working\u2026</> : 'Wipe demo products'}
          </button>
        </div>
      </section>

      <section className="card p-5">
        <p className="text-[13px] font-semibold">Live products</p>
        <p className="mt-1 text-[12px] text-muted">
          Pausing hides a product from the store without deleting it. A product with a paid order
          can only ever be paused.
        </p>

        {live.length === 0 ? (
          <div className="mt-4">
            <Empty title="Nothing live" body="Approve a vendor upload to put a product in the store." />
          </div>
        ) : (
          <div className="mt-4 space-y-2">
            {live.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="line-clamp-1 text-[13px] font-medium">{p.title}</p>
                  <p className="text-[11.5px] text-muted">
                    {naira(p.item_price)} \u00b7 {p.quantity} in this cycle
                    {p.is_demo ? ' \u00b7 demo' : ''}
                  </p>
                </div>
                <button type="button" disabled={busy} onClick={() => pause(p)} className="btn-quiet btn-sm">
                  Pause
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <PausedList busy={busy} onResume={resume} />
    </div>
  );
}

function PausedList({ busy, onResume }) {
  const [rows, setRows] = useState([]);

  useEffect(() => {
    supabase
      .from('products')
      .select('*')
      .in('status', ['paused', 'sold_out'])
      .order('title')
      .then(({ data }) => setRows(data || []));
  }, [busy]);

  if (rows.length === 0) return null;

  return (
    <section className="card p-5">
      <p className="text-[13px] font-semibold">Paused and sold out</p>
      <div className="mt-3 space-y-2">
        {rows.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="line-clamp-1 text-[13px] font-medium">{p.title}</p>
              <p className="text-[11.5px] text-muted">
                {p.status} \u00b7 {p.quantity} left
              </p>
            </div>
            <button type="button" disabled={busy} onClick={() => onResume(p)} className="btn-quiet btn-sm">
              Resume
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
