import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useCart } from '../lib/cart-context';
import { useStore } from '../lib/store-context';
import { useAuth } from '../lib/auth-context';
import { naira, kg, laneLabel, priceCart, COURIER_AREAS, courierRate, shippingRateNote, cartRate, JOIN_ANY_BATCH } from '../lib/pricing';
import PriceBreakdown from '../components/PriceBreakdown';
import { Empty, Notice, Field, Spinner } from '../components/ui';

export default function Checkout() {
  const { cart, clear } = useCart();
  const { settings } = useStore();
  const { user, profile } = useAuth();
  const nav = useNavigate();

  const [form, setForm] = useState({
    full_name: profile?.full_name || '',
    email: profile?.email || user?.email || '',
    phone: profile?.phone || '',
    address: '',
    city: '',
    courier_area: 'lagos_mainland',
    referral_code: '',
    refund_bank: '',
    refund_account_number: '',
    refund_account_name: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [joinBatch, setJoinBatch] = useState(false);

  const priced = useMemo(
    () => priceCart(settings, cart, form.courier_area),
    [settings, cart, form.courier_area]
  );

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  if (cart.length === 0) {
    return (
      <div className="shell py-16">
        <Empty
          title="Nothing to check out"
          body="Your cart is empty. Add a product first and the breakdown will follow you here."
          action={
            <Link to="/" className="btn-primary btn-sm">
              Browse the catalogue
            </Link>
          }
        />
      </div>
    );
  }

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const items = cart.map((l) => ({
        product_id: l.product.id,
        qty: l.qty,
        variant: l.variant || null,
      }));

      const { data, error: rpcError } = await supabase.rpc('place_order', {
        p_items: items,
        p_email: form.email.trim(),
        p_full_name: form.full_name.trim(),
        p_phone: form.phone.trim(),
        p_address: form.address.trim(),
        p_city: form.city.trim(),
        p_courier_area: form.courier_area,
        p_referral_code: form.referral_code.trim() || null,
        p_join_batch: joinBatch ? JOIN_ANY_BATCH : null,
        p_refund_bank: form.refund_bank.trim() || null,
        p_refund_account_number: form.refund_account_number.trim() || null,
        p_refund_account_name: form.refund_account_name.trim() || null,
      });

      if (rpcError) throw new Error(rpcError.message);

      // Remember the email for this order so the guest can open the order page
      // straight after checkout without signing in.
      try {
        sessionStorage.setItem(`zen.order.${data.reference}`, form.email.trim().toLowerCase());
      } catch {
        /* storage blocked — the tracking page still works with reference + email */
      }

      clear();
      nav(`/order/${data.reference}`, { state: { justPlaced: true } });
    } catch (err) {
      setError(err.message || 'Could not place the order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="shell py-8 sm:py-12">
      <div className="mb-6">
        <p className="eyebrow mb-2">Checkout</p>
        <h1 className="h2">Where should we send it?</h1>
      </div>

      <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr] lg:gap-10">
        <div className="space-y-5">
          <div className="card p-5">
            <p className="mb-4 text-[13px] font-semibold">Contact</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" htmlFor="full_name">
                <input
                  id="full_name"
                  required
                  value={form.full_name}
                  onChange={set('full_name')}
                  className="field"
                  autoComplete="name"
                />
              </Field>
              <Field label="Phone" htmlFor="phone" hint="We use this on WhatsApp if we need to reach you.">
                <input
                  id="phone"
                  required
                  value={form.phone}
                  onChange={set('phone')}
                  className="field"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="0801 234 5678"
                />
              </Field>
            </div>
            <div className="mt-4">
              <Field
                label="Email"
                htmlFor="email"
                hint="Your receipt and order updates go here."
              >
                <input
                  id="email"
                  type="email"
                  required
                  value={form.email}
                  onChange={set('email')}
                  className="field"
                  autoComplete="email"
                />
              </Field>
            </div>
          </div>

          <div className="card p-5">
            <p className="mb-4 text-[13px] font-semibold">Delivery address</p>
            <div className="space-y-4">
              <Field label="Street address" htmlFor="address">
                <input
                  id="address"
                  required
                  value={form.address}
                  onChange={set('address')}
                  className="field"
                  autoComplete="street-address"
                  placeholder="12 Adeola Odeku Street, Flat 3"
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="City / area" htmlFor="city">
                  <input
                    id="city"
                    required
                    value={form.city}
                    onChange={set('city')}
                    className="field"
                    autoComplete="address-level2"
                    placeholder="Victoria Island"
                  />
                </Field>
                <Field label="Courier zone" htmlFor="courier_area">
                  <select
                    id="courier_area"
                    value={form.courier_area}
                    onChange={set('courier_area')}
                    className="field"
                  >
                    {COURIER_AREAS.map((a) => (
                      <option key={a.value} value={a.value}>
                        {a.label} — {naira(courierRate(settings, a.value))}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <p className="text-[11.5px] leading-relaxed text-muted">
                Local courier is charged once per order, not per batch, and is fixed by the zone
                you pick here.
              </p>
            </div>
          </div>

          <div className="card p-5">
            <p className="mb-1 text-[13px] font-semibold">Refund account</p>
            <p className="mb-3 text-[11.5px] leading-relaxed text-muted">
              Optional. If you give us these now, a refund can be paid straight away instead of us
              having to ask you later. We never ask for a passport, an ID card or a selfie.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Bank" htmlFor="refund_bank">
                <input
                  id="refund_bank"
                  value={form.refund_bank}
                  onChange={set('refund_bank')}
                  className="field"
                  placeholder="GTBank"
                />
              </Field>
              <Field label="Account number" htmlFor="refund_account_number">
                <input
                  id="refund_account_number"
                  value={form.refund_account_number}
                  onChange={set('refund_account_number')}
                  className="field"
                  inputMode="numeric"
                  placeholder="0123456789"
                />
              </Field>
            </div>
            <div className="mt-4">
              <Field label="Account name" htmlFor="refund_account_name">
                <input
                  id="refund_account_name"
                  value={form.refund_account_name}
                  onChange={set('refund_account_name')}
                  className="field"
                  placeholder="As it appears on the account"
                />
              </Field>
            </div>
          </div>

          <div className="card p-5">
            <p className="mb-1 text-[13px] font-semibold">Referral code</p>
            <p className="mb-3 text-[11.5px] text-muted">Optional. Leave blank if you do not have one.</p>
            <input
              value={form.referral_code}
              onChange={set('referral_code')}
              className="field uppercase"
              placeholder="Z1A2B3C4"
              aria-label="Referral code"
            />
          </div>

          {priced.batches.length > 1 && (
            <Notice tone="accent" title={`This order will ship in ${priced.batches.length} batches`}>
              Your items leave from different airports, so they travel on separate cycles and are
              charged separately. Local courier is still charged once for the whole order.
            </Notice>
          )}

          {error && (
            <Notice tone="bad" title="We could not place the order">
              {error}
            </Notice>
          )}
        </div>

        <div className="lg:sticky lg:top-20 lg:self-start">
          <div className="card p-5">
            <p className="mb-3 text-[13px] font-semibold">Order summary</p>

            <div className="mb-4 space-y-2.5">
              {priced.lines.map((l) => (
                <div key={l.key} className="flex items-start justify-between gap-3 text-[12.5px]">
                  <div className="min-w-0">
                    <p className="line-clamp-1 font-medium">{l.product.title}</p>
                    <p className="text-[11.5px] text-muted">
                      {l.qty} × {naira(l.product.item_price)}
                      {l.variant ? ` · ${l.variant}` : ''}
                    </p>
                  </div>
                  <p className="tnum shrink-0">{naira(l.lineTotal)}</p>
                </div>
              ))}
            </div>

            <div className="divider mb-3" />

            <PriceBreakdown
              item={priced.itemsTotal}
              service={priced.serviceTotal}
              shipping={priced.shippingTotal}
              courier={priced.courier}
              total={priced.total}
              title={null}
            />

            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              {shippingRateNote(settings, cartRate(settings, cart))}
            </p>

            {priced.batches.some((b) => b.shipType !== 'sea_cbm') && (
              <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-line bg-white px-3.5 py-3">
                <input
                  type="checkbox"
                  checked={joinBatch}
                  onChange={(e) => setJoinBatch(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
                />
                <span className="text-[12px] leading-relaxed">
                  <span className="font-semibold">Share a kilogram with other buyers</span>
                  <span className="mt-0.5 block text-[11.5px] text-muted">
                    Freight is billed per kg, so a light item still pays for a whole one. If another
                    paid order is going to {form.city || 'your city'} in the same shipping cycle, you
                    share that kilogram and both pay less. If nobody joins, you pay the solo price —
                    nothing is lost by ticking this.
                  </span>
                </span>
              </label>
            )}

            <button type="submit" disabled={submitting} className="btn-primary mt-4 w-full">
              {submitting ? (
                <>
                  <Spinner /> Placing order…
                </>
              ) : (
                <>Pay {naira(priced.total)}</>
              )}
            </button>

            <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
              You will get a reference code and our OPay account details on the next screen. Your
              order is confirmed once we match your transfer.
            </p>
          </div>

          {priced.batches.length > 0 && (
            <div className="mt-3 space-y-2">
              {priced.batches.map((b) => (
                <div key={b.key} className="rounded-xl border border-line bg-white px-3.5 py-2.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-[12.5px] font-medium">
                      {laneLabel(b.shipType, b.origin, b.destination)}
                    </p>
                    <p className="tnum text-[12.5px]">{naira(b.cost)}</p>
                  </div>
                  <p className="mt-0.5 text-[11.5px] text-muted">
                    {b.shipType === 'sea_cbm'
                      ? `${b.cbm} CBM`
                      : `${kg(b.billedWeight ?? b.weight)}${b.minimumApplied ? ` (sea minimum ${kg(b.billedWeight)})` : ''}`}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </form>
    </div>
  );
}
