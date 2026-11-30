import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useStore } from '../lib/store-context';
import {
  naira,
  kg,
  laneLabel,
  ORDER_STATUS_LABEL,
  ORDER_TIMELINE,
  statusTone,
} from '../lib/pricing';
import { Badge, Spinner, Notice, Empty } from '../components/ui';
import { downloadReceipt } from '../lib/receipt';

export default function Order() {
  const { reference } = useParams();
  const { state } = useLocation();
  const { settings } = useStore();

  const [order, setOrder] = useState(null);
  const [items, setItems] = useState([]);
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);

      // 1. Signed in? The customer can open their own order by reference.
      const { data: mine } = await supabase.rpc('get_my_order', { p_reference: reference });
      if (!alive) return;
      if (mine?.order) {
        setOrder(mine.order);
        setItems(mine.items || []);
        setBatches(mine.batches || []);
        setLoading(false);
        return;
      }

      // 2. Just checked out? The email is held for this browser session only.
      const email = sessionStorage.getItem(`zen.order.${reference}`);
      if (email) {
        const { data: guest } = await supabase.rpc('get_order', {
          p_reference: reference,
          p_email: email,
        });
        if (!alive) return;
        if (guest?.order) {
          setOrder(guest.order);
          setItems(guest.items || []);
          setBatches(guest.batches || []);
          setLoading(false);
          return;
        }
      }

      // 3. Otherwise ask for the email on the tracking page.
      setError('not-found');
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [reference]);

  const timeline = useMemo(() => {
    if (!order) return [];
    const idx = ORDER_TIMELINE.indexOf(order.status);
    return ORDER_TIMELINE.map((s, i) => ({
      key: s,
      label: ORDER_STATUS_LABEL[s],
      done: idx >= 0 && i <= idx,
      current: i === idx,
    }));
  }, [order]);

  const copyRef = async () => {
    try {
      await navigator.clipboard.writeText(order.reference);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked \u2014 the code is on screen anyway */
    }
  };

  if (loading) {
    return (
      <div className="shell grid min-h-[60vh] place-items-center">
        <Spinner className="h-6 w-6 text-muted" />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="shell py-16">
        <Empty
          title={error === 'not-found' ? 'We could not find that order' : 'Could not load this order'}
          body={
            error === 'not-found'
              ? 'Check the reference code, or sign in with the email you used at checkout.'
              : error
          }
          action={
            <Link to="/track" className="btn-ghost btn-sm">
              Track an order
            </Link>
          }
        />
      </div>
    );
  }

  const wa = settings?.whatsapp_number || '';
  const waText = encodeURIComponent(
    `Hi Zen Stores \u2014 my order is ${order.reference}. I am sending my payment receipt.`
  );

  return (
    <div className="shell py-8 sm:py-12">
      {state?.justPlaced && (
        <div className="mb-5">
          <Notice tone="ok" title="Order placed">
            Your reference is <span className="font-mono font-semibold">{order.reference}</span>.
            Transfer the total to the OPay account below, put the reference in the narration, then
            send the receipt on WhatsApp.
          </Notice>
        </div>
      )}

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow mb-2">Order</p>
          <h1 className="h2 font-mono tracking-tight">{order.reference}</h1>
          <p className="mt-1.5 text-[12.5px] text-muted">
            Placed{' '}
            {new Date(order.created_at).toLocaleDateString('en-NG', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={statusTone(order.status)}>{ORDER_STATUS_LABEL[order.status]}</Badge>
          <button type="button" onClick={copyRef} className="btn-ghost btn-sm">
            {copied ? 'Copied' : 'Copy reference'}
          </button>
          <button
            type="button"
            onClick={() => downloadReceipt(order, items, batches, settings)}
            className="btn-ghost btn-sm"
          >
            Download receipt
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr] lg:gap-10">
        <div className="space-y-5">
          {(order.status === 'awaiting_payment' || order.status === 'part_payment') && (
            <div className="card overflow-hidden">
              <div className="bg-accent px-5 py-3 text-white">
                <p className="text-[13px] font-semibold">Pay to confirm this order</p>
              </div>
              <div className="p-5">
                <div className="mb-4 rounded-xl border border-line bg-cream p-4 text-center">
                  <p className="text-[11px] uppercase tracking-wider text-muted">Reference code</p>
                  <p className="mt-1 font-mono text-[26px] font-bold tracking-[0.08em]">
                    {order.reference}
                  </p>
                  <p className="mt-1 text-[11.5px] text-muted">
                    Put this in the transfer narration
                  </p>
                </div>

                <dl className="space-y-2.5 text-[13px]">
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted">Bank</dt>
                    <dd className="font-medium">{settings?.opay_bank || 'OPay'}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted">Account name</dt>
                    <dd className="font-medium">{settings?.opay_account_name}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted">Account number</dt>
                    <dd className="font-mono font-semibold">{settings?.opay_account_number}</dd>
                  </div>
                  <div className="flex justify-between gap-4 border-t border-line pt-2.5">
                    <dt className="text-muted">Amount</dt>
                    <dd className="tnum text-[16px] font-semibold">{naira(order.total)}</dd>
                  </div>
                </dl>

                <div className="mt-4">
                  <Notice tone="warn">
                    Zen Stores will never ask you to pay a different account. If anyone sends you
                    other details, it is not us \u2014 check with us on WhatsApp first.
                  </Notice>
                </div>

                <a
                  href={`https://wa.me/${wa}?text=${waText}`}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="btn-primary mt-4 w-full"
                >
                  Send your receipt on WhatsApp
                </a>

                {order.expires_at && (
                  <p className="mt-3 text-center text-[11.5px] text-muted">
                    Payment window closes{' '}
                    {new Date(order.expires_at).toLocaleString('en-NG', {
                      day: 'numeric',
                      month: 'short',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="card p-5">
            <p className="mb-4 text-[13px] font-semibold">Progress</p>
            <ol className="space-y-0">
              {timeline.map((t, i) => (
                <li key={t.key} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <span
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${
                        t.done ? 'bg-ink text-white' : 'border border-line bg-white text-muted'
                      }`}
                    >
                      {t.done ? '\u2713' : i + 1}
                    </span>
                    {i < timeline.length - 1 && (
                      <span
                        className={`my-0.5 w-px flex-1 ${t.done ? 'bg-ink/30' : 'bg-line'}`}
                        style={{ minHeight: 18 }}
                      />
                    )}
                  </div>
                  <div className={`pb-4 ${t.current ? '' : 'opacity-70'}`}>
                    <p className={`text-[13px] ${t.current ? 'font-semibold' : 'font-medium'}`}>
                      {t.label}
                    </p>
                    {t.current && (
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        This is where your order is right now.
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="card p-5">
            <p className="mb-3 text-[13px] font-semibold">Items</p>
            <div className="space-y-3">
              {items.map((it) => (
                <div key={it.id} className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium">{it.title}</p>
                    <p className="text-[11.5px] text-muted">
                      {it.qty} \u00d7 {naira(it.unit_price)}
                      {it.variant ? ` \u00b7 ${it.variant}` : ''}
                    </p>
                    <p className="text-[11.5px] text-muted">
                      {it.ship_type === 'sea_cbm'
                        ? `${Number(it.cbm || 0)} CBM`
                        : kg(it.weight_kg)}{' '}
                      \u00b7 {laneLabel(it.ship_type, it.origin, it.destination)}
                    </p>
                  </div>
                  <p className="tnum shrink-0 text-[13px]">{naira(it.line_total)}</p>
                </div>
              ))}
            </div>
          </div>

          {batches.length > 0 && (
            <div className="card p-5">
              <p className="mb-1 text-[13px] font-semibold">
                Shipment{batches.length > 1 ? `s (${batches.length})` : ''}
              </p>
              <p className="mb-3 text-[11.5px] text-muted">
                Each route travels on its own cycle. Local courier is charged once for the whole
                order.
              </p>
              <div className="space-y-2.5">
                {batches.map((b) => (
                  <div key={b.id} className="rounded-xl border border-line bg-cream px-3.5 py-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-[12.5px] font-medium">{b.label}</p>
                      <p className="tnum text-[12.5px]">{naira(b.shipping_cost)}</p>
                    </div>
                    <p className="mt-0.5 text-[11.5px] text-muted">
                      {b.ship_type === 'sea_cbm'
                        ? `${b.total_cbm} CBM`
                        : kg(b.total_weight)}
                      {b.cutoff_date &&
                        ` \u00b7 cycle closes ${new Date(b.cutoff_date + 'T23:59:59').toLocaleDateString(
                          'en-NG',
                          { day: 'numeric', month: 'short' }
                        )}`}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:sticky lg:top-20 lg:self-start">
          <div className="card p-5">
            <p className="mb-3 text-[13px] font-semibold">What you paid for</p>
            <div className="divide-y divide-line/70">
              <div className="prow">
                <span className="text-ink2">Items</span>
                <span className="tnum">{naira(order.items_total)}</span>
              </div>
              <div className="prow">
                <span className="text-ink2">Service fee</span>
                <span className="tnum">{naira(order.service_fee_total)}</span>
              </div>
              <div className="prow">
                <span className="text-ink2">Shipping</span>
                <span className="tnum">{naira(order.shipping_total)}</span>
              </div>
              <div className="prow">
                <span className="text-ink2">Local courier</span>
                <span className="tnum">{naira(order.courier_fee)}</span>
              </div>
            </div>
            <div className="prow-total mt-1">
              <span>Total</span>
              <span className="tnum text-[18px]">{naira(order.total)}</span>
            </div>

            <div className="divider my-4" />

            <p className="mb-1 text-[11px] uppercase tracking-wider text-muted">Delivering to</p>
            <p className="text-[13px] leading-relaxed">
              {order.full_name}
              <br />
              {order.address}
              <br />
              {order.city}
            </p>
            <p className="mt-2 text-[12px] text-muted">{order.phone}</p>
            <p className="text-[12px] text-muted">{order.email}</p>

            <a
              href={`https://wa.me/${wa}?text=${waText}`}
              target="_blank"
              rel="noreferrer noopener"
              className="btn-ghost btn-sm mt-4 w-full"
            >
              Message us on WhatsApp
            </a>
          </div>

          <div className="mt-3 rounded-xl border border-line bg-white p-4">
            <p className="mb-1.5 text-[12.5px] font-semibold">Tracking your parcel in China</p>
            <p className="text-[11.5px] leading-relaxed text-muted">
              Once your item is purchased, the Echan Mall app gives you an MSL number. You can
              follow the parcel on cargobst.com with that number. We also post the same number on
              this page when it is issued.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
