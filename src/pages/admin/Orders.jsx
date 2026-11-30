import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useStore } from '../../lib/store-context';
import { naira, kg, laneLabel, ORDER_STATUS_LABEL, statusTone } from '../../lib/pricing';
import { Badge, Spinner, Empty, Notice, Field, Tabs } from '../../components/ui';
import { downloadReceipt } from '../../lib/receipt';
import { logAction } from './log';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'awaiting_payment', label: 'Awaiting payment' },
  { value: 'paid', label: 'Paid' },
  { value: 'purchased', label: 'Purchased' },
  { value: 'in_transit', label: 'In transit' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];

const NEXT_STATUS = {
  paid: ['purchased', 'in_transit', 'cancelled'],
  purchased: ['in_transit', 'cancelled'],
  in_transit: ['arrived', 'out_for_delivery'],
  arrived: ['out_for_delivery'],
  out_for_delivery: ['delivered'],
};

export default function Orders({ onChanged }) {
  const { settings } = useStore();
  const [orders, setOrders] = useState([]);
  const [items, setItems] = useState({});
  const [batches, setBatches] = useState({});
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const load = async () => {
    setLoading(true);
    const { data, error: e } = await supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);
    if (e) setError(e.message);
    else setOrders(data || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const openOrder = async (o) => {
    if (openId === o.id) {
      setOpenId(null);
      return;
    }
    setOpenId(o.id);
    if (!items[o.id]) {
      const [it, ba] = await Promise.all([
        supabase.from('order_items').select('*').eq('order_id', o.id),
        supabase.from('order_batches').select('*').eq('order_id', o.id),
      ]);
      setItems((s) => ({ ...s, [o.id]: it.data || [] }));
      setBatches((s) => ({ ...s, [o.id]: ba.data || [] }));
    }
  };

  const setStatus = async (order, status) => {
    setBusy(true);
    setError(null);
    try {
      const patch = { status, updated_at: new Date().toISOString() };
      if (status === 'paid') patch.payment_status = 'paid';
      if (status === 'cancelled') patch.payment_status = 'unpaid';

      const { error: e } = await supabase.from('orders').update(patch).eq('id', order.id);
      if (e) throw e;

      // Cancelling returns the quantity to the listing.
      if (status === 'cancelled') {
        const lines = items[order.id] || [];
        for (const l of lines) {
          if (!l.product_id) continue;
          const { data: p } = await supabase
            .from('products')
            .select('quantity, status')
            .eq('id', l.product_id)
            .maybeSingle();
          if (p) {
            await supabase
              .from('products')
              .update({
                quantity: p.quantity + l.qty,
                status: p.status === 'sold_out' ? 'live' : p.status,
              })
              .eq('id', l.product_id);
          }
        }
      }

      // Queue the customer email for the status change.
      const subject =
        status === 'paid'
          ? `Payment received \u2014 ${order.reference}`
          : status === 'purchased'
          ? `We have purchased your item \u2014 ${order.reference}`
          : `Order update \u2014 ${order.reference}`;
      await supabase.from('email_log').insert({
        to_email: order.email,
        subject,
        kind: status === 'purchased' ? 'purchased' : 'status',
        order_id: order.id,
        status: 'queued',
        body:
          status === 'purchased'
            ? `Your item has been purchased from the supplier. From this point the order is no longer refundable. Order ${order.reference}.`
            : `Your order ${order.reference} is now: ${ORDER_STATUS_LABEL[status]}.`,
      });

      await logAction(`Set order ${status}`, 'order', order.id, { reference: order.reference });
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message || 'Could not update the order.');
    } finally {
      setBusy(false);
    }
  };

  const filtered = useMemo(() => {
    let list = orders;
    if (filter !== 'all') list = list.filter((o) => o.status === filter);
    if (q.trim()) {
      const n = q.trim().toLowerCase();
      list = list.filter(
        (o) =>
          o.reference.toLowerCase().includes(n) ||
          o.email.toLowerCase().includes(n) ||
          o.full_name.toLowerCase().includes(n)
      );
    }
    return list;
  }, [orders, filter, q]);

  if (loading) {
    return (
      <div className="grid place-items-center py-16">
        <Spinner className="h-6 w-6 text-muted" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-col gap-2.5 sm:flex-row">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search reference, name or email"
          className="field flex-1"
          aria-label="Search orders"
        />
      </div>

      <div className="mb-4">
        <Tabs
          tabs={FILTERS.map((f) => ({
            ...f,
            count: f.value === 'all' ? orders.length : orders.filter((o) => o.status === f.value).length || undefined,
          }))}
          value={filter}
          onChange={setFilter}
        />
      </div>

      {error && <div className="mb-3"><Notice tone="bad">{error}</Notice></div>}

      {filtered.length === 0 ? (
        <Empty title="No orders here" body="Orders appear as soon as a customer checks out." />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((o) => {
            const open = openId === o.id;
            return (
              <div key={o.id} className="card overflow-hidden">
                <button
                  type="button"
                  onClick={() => openOrder(o)}
                  className="flex w-full flex-wrap items-center gap-3 p-3.5 text-left"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-[12.5px] font-semibold">{o.reference}</p>
                    <p className="mt-0.5 text-[11.5px] text-muted">
                      {o.full_name} \u00b7 {o.email}
                    </p>
                    <p className="text-[11px] text-muted">
                      {new Date(o.created_at).toLocaleString('en-NG', {
                        day: 'numeric',
                        month: 'short',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                  <Badge tone={statusTone(o.status)}>{ORDER_STATUS_LABEL[o.status]}</Badge>
                  <p className="tnum text-[13.5px] font-semibold">{naira(o.total)}</p>
                </button>

                {open && (
                  <div className="border-t border-line bg-cream/60 p-4">
                    <div className="grid gap-4 lg:grid-cols-2">
                      <div>
                        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Items
                        </p>
                        <div className="space-y-2">
                          {(items[o.id] || []).map((it) => (
                            <div key={it.id} className="flex items-start justify-between gap-3 text-[12.5px]">
                              <div className="min-w-0">
                                <p className="line-clamp-1 font-medium">{it.title}</p>
                                <p className="text-[11px] text-muted">
                                  {it.qty} \u00d7 {naira(it.unit_price)} \u00b7{' '}
                                  {it.ship_type === 'sea_cbm' ? `${it.cbm} CBM` : kg(it.weight_kg)} \u00b7{' '}
                                  {laneLabel(it.ship_type, it.origin, it.destination)}
                                </p>
                              </div>
                              <p className="tnum shrink-0">{naira(it.line_total)}</p>
                            </div>
                          ))}
                        </div>

                        <div className="mt-3 space-y-1 border-t border-line pt-2.5 text-[12.5px]">
                          <p className="flex justify-between"><span className="text-muted">Items</span><span className="tnum">{naira(o.items_total)}</span></p>
                          <p className="flex justify-between"><span className="text-muted">Service fee</span><span className="tnum">{naira(o.service_fee_total)}</span></p>
                          <p className="flex justify-between"><span className="text-muted">Shipping</span><span className="tnum">{naira(o.shipping_total)}</span></p>
                          <p className="flex justify-between"><span className="text-muted">Courier</span><span className="tnum">{naira(o.courier_fee)}</span></p>
                          <p className="flex justify-between border-t border-line pt-1.5 font-semibold"><span>Total</span><span className="tnum">{naira(o.total)}</span></p>
                        </div>
                      </div>

                      <div>
                        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Delivery
                        </p>
                        <p className="text-[12.5px] leading-relaxed">
                          {o.full_name}<br />
                          {o.address}<br />
                          {o.city} \u00b7 {o.courier_area.replace(/_/g, ' ')}<br />
                          {o.phone}
                        </p>

                        {(batches[o.id] || []).length > 0 && (
                          <>
                            <p className="mb-2 mt-4 text-[11px] font-semibold uppercase tracking-wider text-muted">
                              Shipments
                            </p>
                            <div className="space-y-1.5">
                              {(batches[o.id] || []).map((b) => (
                                <div key={b.id} className="flex justify-between gap-3 text-[12px]">
                                  <span className="text-muted">{b.label}</span>
                                  <span className="tnum">{naira(b.shipping_cost)}</span>
                                </div>
                              ))}
                            </div>
                          </>
                        )}

                        <div className="mt-4 flex flex-wrap gap-2">
                          {(NEXT_STATUS[o.status] || []).map((s) => (
                            <button
                              key={s}
                              type="button"
                              disabled={busy}
                              onClick={() => setStatus(o, s)}
                              className={s === 'cancelled' ? 'btn-ghost btn-sm' : 'btn-dark btn-sm'}
                            >
                              {s === 'purchased' ? 'Mark as purchased' : `Mark ${ORDER_STATUS_LABEL[s].toLowerCase()}`}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => downloadReceipt(o, items[o.id] || [], batches[o.id] || [], settings)}
                            className="btn-quiet btn-sm"
                          >
                            Receipt
                          </button>
                        </div>

                        {o.status === 'purchased' && (
                          <p className="mt-2 text-[11.5px] text-muted">
                            The refund window is closed. The customer was emailed automatically.
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
