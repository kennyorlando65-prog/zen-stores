import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../lib/cart-context';
import { useStore } from '../lib/store-context';
import { naira, kg, laneLabel, priceCart, COURIER_AREAS, courierRate } from '../lib/pricing';
import PriceBreakdown from '../components/PriceBreakdown';
import { Empty, Notice } from '../components/ui';

export default function Cart() {
  const { cart, setQty, remove, clear } = useCart();
  const { settings } = useStore();
  const nav = useNavigate();
  const [area, setArea] = useState('lagos_mainland');

  const priced = useMemo(() => priceCart(settings, cart, area), [settings, cart, area]);

  if (cart.length === 0) {
    return (
      <div className="shell py-16">
        <Empty
          title="Your cart is empty"
          body="Pick something from the catalogue and the full price breakdown will show up here."
          action={
            <Link to="/" className="btn-primary btn-sm">
              Browse the catalogue
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="shell py-8 sm:py-12">
      <div className="mb-6 flex items-end justify-between">
        <div>
          <p className="eyebrow mb-2">Cart</p>
          <h1 className="h2">
            {cart.length} item{cart.length === 1 ? '' : 's'}
          </h1>
        </div>
        <button type="button" onClick={clear} className="btn-quiet btn-sm">
          Clear cart
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr] lg:gap-10">
        <div className="space-y-3">
          {priced.lines.map((l) => {
            const p = l.product;
            return (
              <div key={l.key} className="card flex gap-3.5 p-3.5">
                <Link to={`/product/${p.id}`} className="shrink-0">
                  <div className="h-[84px] w-[84px] overflow-hidden rounded-lg bg-sand">
                    {p.images?.[0] ? (
                      <img src={p.images[0]} alt="" className="h-full w-full object-cover" />
                    ) : null}
                  </div>
                </Link>

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link to={`/product/${p.id}`} className="line-clamp-2 text-[13.5px] font-medium hover:underline">
                        {p.title}
                      </Link>
                      {l.variant && <p className="mt-0.5 text-[12px] text-muted">{l.variant}</p>}
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {p.ship_type === 'sea_cbm'
                          ? `${Number(p.cbm || 0)} CBM`
                          : kg(p.weight_kg)}{' '}
                        \u00b7 {laneLabel(p.ship_type, p.origin, p.destination)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => remove(l.key)}
                      className="shrink-0 text-[12px] text-muted hover:text-bad"
                      aria-label={`Remove ${p.title}`}
                    >
                      Remove
                    </button>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-3">
                    <div className="inline-flex items-center rounded-full border border-line">
                      <button
                        type="button"
                        onClick={() => setQty(l.key, l.qty - 1)}
                        className="grid h-8 w-8 place-items-center rounded-l-full text-ink2 hover:bg-sand"
                        aria-label="Decrease"
                      >
                        \u2212
                      </button>
                      <span className="tnum w-8 text-center text-[13px] font-semibold">{l.qty}</span>
                      <button
                        type="button"
                        onClick={() => setQty(l.key, l.qty + 1)}
                        className="grid h-8 w-8 place-items-center rounded-r-full text-ink2 hover:bg-sand"
                        aria-label="Increase"
                      >
                        +
                      </button>
                    </div>
                    <p className="tnum text-[14px] font-semibold">{naira(l.lineTotal)}</p>
                  </div>
                </div>
              </div>
            );
          })}

          {priced.batches.length > 1 && (
            <Notice tone="accent" title={`This order will ship in ${priced.batches.length} batches`}>
              Your items leave from different airports, so they travel on separate cycles and are
              charged separately. Local courier is still charged once for the whole order.
            </Notice>
          )}
        </div>

        <div className="lg:sticky lg:top-20 lg:self-start">
          <div className="card p-5">
            <p className="mb-3 text-[13px] font-semibold">Order summary</p>

            <div className="mb-4">
              <label className="label" htmlFor="cart-area">
                Delivering to
              </label>
              <select
                id="cart-area"
                value={area}
                onChange={(e) => setArea(e.target.value)}
                className="field"
              >
                {COURIER_AREAS.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label} \u2014 {naira(courierRate(settings, a.value))}
                  </option>
                ))}
              </select>
            </div>

            <PriceBreakdown
              item={priced.itemsTotal}
              service={priced.serviceTotal}
              shipping={priced.shippingTotal}
              courier={priced.courier}
              total={priced.total}
              title={null}
            />

            <button type="button" onClick={() => nav('/checkout')} className="btn-primary mt-4 w-full">
              Continue to checkout
            </button>

            <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
              Shipping is charged on actual weight. Nothing is added after checkout.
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
                    {' \u00b7 '}
                    {b.items.length} item{b.items.length === 1 ? '' : 's'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
