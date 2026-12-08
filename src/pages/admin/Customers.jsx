import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { naira, ORDER_STATUS_LABEL, statusTone } from '../../lib/pricing';
import { Badge, Spinner, Empty, Notice } from '../../components/ui';

/**
 * Customers — every account and what they have ordered.
 *
 * Read-only by design. The audit asked for a view of customer accounts
 * and their orders; changing a role or disabling an account is a
 * separate, deliberate action on the Vendors tab, not something to do
 * by accident while browsing a list.
 *
 * The order count and spend are computed from the orders table, not
 * stored, so they cannot drift.
 */
export default function Customers() {
  const [rows, setRows] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      const [{ data: profiles, error: pErr }, { data: ords, error: oErr }] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, email, full_name, phone, role, is_active, created_at')
          .order('created_at', { ascending: false }),
        supabase
          .from('orders')
          .select('id, reference, email, customer_id, total, status, payment_status, created_at')
          .order('created_at', { ascending: false }),
      ]);
      if (!alive) return;
      if (pErr || oErr) setError(pErr?.message || oErr?.message);
      else {
        setRows(profiles || []);
        setOrders(ords || []);
      }
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Group orders by account. A guest order has no customer_id, so it is
  // matched on email instead — that is how a guest becomes a customer
  // when they later sign up with the same address.
  const byCustomer = useMemo(() => {
    const map = new Map();
    for (const o of orders) {
      const key = o.customer_id || `email:${(o.email || '').toLowerCase()}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(o);
    }
    return map;
  }, [orders]);

  const enriched = useMemo(() => {
    return rows.map((p) => {
      const mine = [
        ...(byCustomer.get(p.id) || []),
        ...(byCustomer.get(`email:${(p.email || '').toLowerCase()}`) || []),
      ];
      const paid = mine.filter((o) => o.payment_status === 'paid');
      return {
        ...p,
        orderCount: mine.length,
        paidCount: paid.length,
        spend: paid.reduce((s, o) => s + Number(o.total || 0), 0),
        orders: mine,
      };
    });
  }, [rows, byCustomer]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return enriched;
    return enriched.filter(
      (c) =>
        (c.email || '').toLowerCase().includes(needle) ||
        (c.full_name || '').toLowerCase().includes(needle) ||
        (c.phone || '').includes(needle)
    );
  }, [enriched, q]);

  const guestOrders = useMemo(
    () => orders.filter((o) => !o.customer_id),
    [orders]
  );

  if (loading) {
    return (
      <div className="grid place-items-center py-16">
        <Spinner className="h-6 w-6 text-muted" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {error && <Notice tone="bad">{error}</Notice>}

      <div className="card p-5">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="text-[13px] font-semibold">Customer accounts</p>
            <p className="mt-0.5 text-[11.5px] text-muted">
              {rows.length} account{rows.length === 1 ? '' : 's'} · {orders.length} order
              {orders.length === 1 ? '' : 's'} in total
            </p>
          </div>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name, email or phone"
            className="field max-w-xs"
            aria-label="Search customers"
          />
        </div>

        {filtered.length === 0 ? (
          <Empty
            title={rows.length === 0 ? 'No accounts yet' : 'No match'}
            body={
              rows.length === 0
                ? 'Nobody has signed up. Guest orders still appear below.'
                : 'Nothing matches that search.'
            }
          />
        ) : (
          <ul className="divide-y divide-line">
            {filtered.map((c) => (
              <li key={c.id} className="py-2.5">
                <button
                  type="button"
                  onClick={() => setOpen(open === c.id ? null : c.id)}
                  className="flex w-full flex-wrap items-center gap-3 text-left"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-medium">
                      {c.full_name || '(no name)'}
                    </p>
                    <p className="truncate text-[11.5px] text-muted">
                      {c.email}
                      {c.phone ? ` · ${c.phone}` : ''}
                    </p>
                  </div>
                  <Badge tone={c.role === 'admin' ? 'ok' : 'neutral'}>{c.role}</Badge>
                  {!c.is_active && <Badge tone="bad">disabled</Badge>}
                  <span className="tnum shrink-0 text-[11.5px] text-muted">
                    {c.orderCount} order{c.orderCount === 1 ? '' : 's'}
                  </span>
                  <span className="tnum w-24 shrink-0 text-right text-[12px]">
                    {naira(c.spend)}
                  </span>
                </button>

                {open === c.id && (
                  <div className="mt-2 rounded-xl border border-line bg-sand/40 p-3">
                    {c.orders.length === 0 ? (
                      <p className="text-[11.5px] text-muted">No orders yet.</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {c.orders.map((o) => (
                          <li key={o.id} className="flex flex-wrap items-center gap-2 text-[11.5px]">
                            <span className="font-mono">{o.reference}</span>
                            <Badge tone={statusTone(o.status)}>
                              {ORDER_STATUS_LABEL[o.status] || o.status}
                            </Badge>
                            <span className="text-muted">
                              {new Date(o.created_at).toLocaleDateString()}
                            </span>
                            <span className="tnum ml-auto">{naira(o.total)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {guestOrders.length > 0 && (
        <div className="card p-5">
          <p className="mb-1 text-[13px] font-semibold">Guest orders</p>
          <p className="mb-3 text-[11.5px] leading-relaxed text-muted">
            Placed without an account. They are matched to an account automatically if the same
            email later signs up.
          </p>
          <ul className="divide-y divide-line">
            {guestOrders.slice(0, 25).map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-2 py-2 text-[11.5px]">
                <span className="font-mono">{o.reference}</span>
                <span className="min-w-0 flex-1 truncate text-muted">{o.email}</span>
                <Badge tone={statusTone(o.status)}>
                  {ORDER_STATUS_LABEL[o.status] || o.status}
                </Badge>
                <span className="tnum">{naira(o.total)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
