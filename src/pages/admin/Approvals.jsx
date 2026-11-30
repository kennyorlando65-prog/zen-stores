import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useStore } from '../../lib/store-context';
import { naira, kg, laneLabel, ratePerKg, ratePerCbm } from '../../lib/pricing';
import { Badge, Spinner, Empty, Notice, Field } from '../../components/ui';
import { logAction } from './log';

/**
 * Approvals queue. Every vendor upload lands here. The admin sets the final
 * customer price and the service fee, and sees the AI duplicate suggestion \u2014
 * which is advisory only and never decides anything.
 */
export default function Approvals({ onChanged }) {
  const { settings, categories } = useStore();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const load = async () => {
    setLoading(true);
    const { data, error: e } = await supabase
      .from('products')
      .select('*, profiles:vendor_id(full_name, email)')
      .eq('status', 'pending')
      .order('created_at', { ascending: true });
    if (e) setError(e.message);
    else setRows(data || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const decide = async (product, action, patch = {}) => {
    setBusy(true);
    setError(null);
    try {
      const { error: e } = await supabase
        .from('products')
        .update({ ...patch, status: action, updated_at: new Date().toISOString() })
        .eq('id', product.id);
      if (e) throw e;
      await logAction(
        action === 'live' ? 'Approved product' : 'Rejected product',
        'product',
        product.id,
        { title: product.title, price: patch.item_price }
      );
      setOpenId(null);
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message || 'Could not update the product.');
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

  if (rows.length === 0) {
    return <Empty title="Nothing waiting" body="Vendor uploads land here for approval before they go live." />;
  }

  return (
    <div className="space-y-3">
      {error && <Notice tone="bad">{error}</Notice>}

      {rows.map((p) => {
        const open = openId === p.id;
        return (
          <div key={p.id} className="card overflow-hidden">
            <div className="flex flex-wrap items-center gap-3 p-3.5">
              <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-sand">
                {p.images?.[0] ? <img src={p.images[0]} alt="" className="h-full w-full object-cover" /> : null}
              </div>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-1 text-[13.5px] font-medium">{p.title}</p>
                <p className="mt-0.5 text-[11.5px] text-muted">
                  {p.profiles?.full_name || p.profiles?.email || 'Vendor'} \u00b7 cost {naira(p.cost_price)} \u00b7
                  profit {naira(p.vendor_profit)} \u00b7{' '}
                  {p.ship_type === 'sea_cbm' ? `${p.cbm} CBM` : kg(p.weight_kg)} \u00b7{' '}
                  {laneLabel(p.ship_type, p.origin, p.destination)}
                </p>
                {p.ai_duplicate_of && (
                  <p className="mt-1 text-[11.5px] font-medium text-warn">
                    \u26a0 AI suggests this may duplicate an existing listing
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setOpenId(open ? null : p.id)}
                className="btn-ghost btn-sm"
              >
                {open ? 'Close' : 'Review'}
              </button>
            </div>

            {open && (
              <ReviewForm
                product={p}
                settings={settings}
                categories={categories}
                busy={busy}
                onApprove={(patch) => decide(p, 'live', patch)}
                onReject={() => decide(p, 'rejected')}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function ReviewForm({ product, settings, categories, busy, onApprove, onReject }) {
  const suggested = Math.round(
    Number(product.cost_price) +
      Number(product.vendor_profit) +
      (Number(product.cost_price) * Number(product.service_fee_pct || 20)) / 100
  );

  const [price, setPrice] = useState(String(product.item_price || suggested));
  const [feePct, setFeePct] = useState(String(product.service_fee_pct ?? 20));
  const [weight, setWeight] = useState(String(product.weight_kg ?? 0));
  const [cbm, setCbm] = useState(String(product.cbm ?? 0));
  const [qty, setQty] = useState(String(product.quantity ?? 0));
  const [cat, setCat] = useState(product.category_id || '');
  const [title, setTitle] = useState(product.title);
  const [desc, setDesc] = useState(product.description || '');

  const rate =
    product.ship_type === 'sea_cbm'
      ? ratePerCbm(settings, product.destination)
      : ratePerKg(settings, product.ship_type, product.origin, product.destination);

  const shipping =
    product.ship_type === 'sea_cbm'
      ? Number(cbm || 0) * rate
      : Number(weight || 0) * rate;

  const serviceFee = (Number(product.cost_price) * Number(feePct || 0)) / 100;
  const margin = Number(price || 0) - Number(product.cost_price) - serviceFee;

  return (
    <div className="border-t border-line bg-cream/60 p-4">
      {product.ai_note && (
        <div className="mb-3">
          <Notice tone="warn" title="AI suggestion \u2014 you decide">
            {product.ai_note}
          </Notice>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Customer-facing title" htmlFor={`t-${product.id}`}>
          <input id={`t-${product.id}`} value={title} onChange={(e) => setTitle(e.target.value)} className="field" />
        </Field>
        <Field label="Category" htmlFor={`c-${product.id}`}>
          <select id={`c-${product.id}`} value={cat} onChange={(e) => setCat(e.target.value)} className="field">
            <option value="">None</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </Field>
      </div>

      <div className="mt-3">
        <Field label="Description" htmlFor={`d-${product.id}`}>
          <textarea id={`d-${product.id}`} rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} className="field" />
        </Field>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-4">
        <Field label="Final price (\u20a6)" htmlFor={`p-${product.id}`} hint={`Suggested ${naira(suggested)}`}>
          <input id={`p-${product.id}`} type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} className="field" />
        </Field>
        <Field label="Service fee %" htmlFor={`f-${product.id}`}>
          <input id={`f-${product.id}`} type="number" min="0" step="0.5" value={feePct} onChange={(e) => setFeePct(e.target.value)} className="field" />
        </Field>
        <Field label="Weight (kg)" htmlFor={`w-${product.id}`}>
          <input id={`w-${product.id}`} type="number" step="0.01" min="0" value={weight} onChange={(e) => setWeight(e.target.value)} className="field" />
        </Field>
        <Field label="Quantity" htmlFor={`q-${product.id}`}>
          <input id={`q-${product.id}`} type="number" min="0" value={qty} onChange={(e) => setQty(e.target.value)} className="field" />
        </Field>
      </div>

      {product.ship_type === 'sea_cbm' && (
        <div className="mt-3 sm:w-1/4">
          <Field label="Volume (CBM)" htmlFor={`cb-${product.id}`}>
            <input id={`cb-${product.id}`} type="number" step="0.01" min="0" value={cbm} onChange={(e) => setCbm(e.target.value)} className="field" />
          </Field>
        </div>
      )}

      <div className="mt-4 rounded-xl border border-line bg-white p-3.5">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
          What the customer will see
        </p>
        <div className="grid gap-1.5 text-[12.5px] sm:grid-cols-2">
          <p className="flex justify-between gap-3">
            <span className="text-muted">Item</span>
            <span className="tnum">{naira(price)}</span>
          </p>
          <p className="flex justify-between gap-3">
            <span className="text-muted">Service fee</span>
            <span className="tnum">{naira(serviceFee)}</span>
          </p>
          <p className="flex justify-between gap-3">
            <span className="text-muted">Shipping</span>
            <span className="tnum">{naira(shipping)}</span>
          </p>
          <p className="flex justify-between gap-3">
            <span className="text-muted">Your margin</span>
            <span className={`tnum ${margin < 0 ? 'text-bad' : ''}`}>{naira(margin)}</span>
          </p>
        </div>
        {margin < 0 && (
          <p className="mt-2 text-[11.5px] font-medium text-bad">
            This price is below cost plus the service fee. You would lose money on every order.
          </p>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            onApprove({
              title: title.trim(),
              description: desc.trim(),
              category_id: cat || null,
              item_price: Number(price) || 0,
              service_fee_pct: Number(feePct) || 0,
              weight_kg: Number(weight) || 0,
              cbm: product.ship_type === 'sea_cbm' ? Number(cbm) || 0 : null,
              quantity: Number(qty) || 0,
            })
          }
          className="btn-primary btn-sm"
        >
          {busy ? <><Spinner /> Saving\u2026</> : 'Approve and publish'}
        </button>
        <button type="button" disabled={busy} onClick={onReject} className="btn-ghost btn-sm">
          Reject
        </button>
        {product.pinduoduo_url && (
          <a
            href={product.pinduoduo_url}
            target="_blank"
            rel="noreferrer noopener"
            className="btn-quiet btn-sm"
          >
            Open Pinduoduo listing
          </a>
        )}
      </div>
    </div>
  );
}
