import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useStore } from '../lib/store-context';
import { useCart } from '../lib/cart-context';
import {
  naira,
  kg,
  laneLabel,
  ratePerKg,
  ratePerCbm,
  lineShipping,
  lineServiceFee,
  courierRate,
  COURIER_AREAS,
  consolidationLabel,
} from '../lib/pricing';
import PriceBreakdown from '../components/PriceBreakdown';
import CycleBanner, { RateStrip } from '../components/CycleBanner';
import { Badge, Spinner, Notice, Empty } from '../components/ui';

export default function Product() {
  const { id } = useParams();
  const nav = useNavigate();
  const { settings, categories } = useStore();
  const { add } = useCart();

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [qty, setQty] = useState(1);
  const [variant, setVariant] = useState({});
  const [area, setArea] = useState('lagos_mainland');
  const [added, setAdded] = useState(false);
  const [quote, setQuote] = useState(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      const { data, error: e } = await supabase
        .from('products')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (!alive) return;
      if (e) setError(e.message);
      else if (!data) setError('not-found');
      else {
        setProduct(data);
        const init = {};
        (data.variants || []).forEach((v) => {
          init[v.name] = v.options?.[0] ?? '';
        });
        setVariant(init);
        setArea(data.destination === 'kano' ? 'kano' : 'lagos_mainland');
      }
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  // Solo vs consolidated freight for this item in the chosen city. The
  // server computes it; the page never invents a saving.
  useEffect(() => {
    if (!product || product.ship_type === 'sea_cbm') {
      setQuote(null);
      return;
    }
    let alive = true;
    (async () => {
      const { data, error: e } = await supabase.rpc('consolidation_quote', {
        p_product_id: product.id,
        p_qty: qty,
        p_courier_area: area,
        p_cycle_id: null,
      });
      if (!alive) return;
      setQuote(e ? null : data);
    })();
    return () => {
      alive = false;
    };
  }, [product, qty, area]);

  const variantLabel = useMemo(
    () =>
      Object.entries(variant)
        .filter(([, v]) => v)
        .map(([k, v]) => `${k}: ${v}`)
        .join(' · '),
    [variant]
  );

  const calc = useMemo(() => {
    if (!product || !settings) return null;
    const item = product.item_price * qty;
    const service = lineServiceFee(product, qty);
    const shipping = lineShipping(settings, product, qty);
    const courier = courierRate(settings, area);
    return {
      item,
      service,
      shipping,
      courier,
      total: item + service + shipping + courier,
      weight: product.weight_kg * qty,
    };
  }, [product, settings, qty, area]);

  if (loading) {
    return (
      <div className="shell grid min-h-[60vh] place-items-center">
        <Spinner className="h-6 w-6 text-muted" />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="shell py-16">
        <Empty
          title={error === 'not-found' ? 'That product is not available' : 'Could not load this product'}
          body={
            error === 'not-found'
              ? 'It may have sold out for this cycle, or the listing was paused.'
              : error
          }
          action={
            <Link to="/" className="btn-ghost btn-sm">
              Back to the catalogue
            </Link>
          }
        />
      </div>
    );
  }

  const soldOut = product.quantity <= 0 || product.status === 'sold_out';
  const isCbm = product.ship_type === 'sea_cbm';
  const rate = isCbm
    ? ratePerCbm(settings, product.destination)
    : ratePerKg(settings, product.ship_type, product.origin, product.destination);
  const category = categories.find((c) => c.id === product.category_id);

  const onAdd = (goToCheckout = false) => {
    add(product, qty, variantLabel || null);
    setAdded(true);
    if (goToCheckout) nav('/checkout');
    else setTimeout(() => setAdded(false), 2200);
  };

  return (
    <div className="shell py-6 sm:py-10">
      <nav className="mb-5 flex items-center gap-1.5 text-[12.5px] text-muted">
        <Link to="/" className="hover:text-ink">Shop</Link>
        <span>/</span>
        {category && (
          <>
            <span>{category.name}</span>
            <span>/</span>
          </>
        )}
        <span className="truncate text-ink2">{product.title}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
        <div>
          <div className="overflow-hidden rounded-[22px] border border-line bg-sand">
            {product.images?.[0] ? (
              <img
                src={product.images[0]}
                alt={product.title}
                className="aspect-square w-full object-cover"
              />
            ) : (
              <div className="grid aspect-square w-full place-items-center text-[11px] uppercase tracking-widest text-muted">
                No photo yet
              </div>
            )}
          </div>
          {product.images?.length > 1 && (
            <div className="mt-2.5 grid grid-cols-4 gap-2.5">
              {product.images.slice(1, 5).map((src, i) => (
                <img
                  key={i}
                  src={src}
                  alt=""
                  className="aspect-square w-full rounded-lg border border-line object-cover"
                />
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge tone="neutral">{laneLabel(product.ship_type, product.origin, product.destination)}</Badge>
            {product.ship_type === 'air' && <Badge tone="neutral">14–21 days</Badge>}
            {(product.ship_type === 'sea' || isCbm) && <Badge tone="neutral">2–3 months</Badge>}
            {soldOut && <Badge tone="bad">Sold out this cycle</Badge>}
          </div>

          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] sm:text-[32px]">
            {product.title}
          </h1>

          <div className="mt-3 flex items-baseline gap-2">
            <p className="tnum text-[26px] font-semibold">{naira(product.item_price)}</p>
            <p className="text-[13px] text-muted">item price</p>
          </div>

          <p className="mt-1 text-[12.5px] text-muted">
            {isCbm ? `${Number(product.cbm || 0)} CBM` : kg(product.weight_kg)} ·{' '}
            {isCbm
              ? 'charged by volume'
              : `billed in ${settings?.billing_step_kg ?? 1} kg steps`}
          </p>

          <div className="mt-4">
            <CycleBanner
              shipType={product.ship_type}
              origin={product.origin}
              destination={product.destination}
            />
          </div>

          {product.description && (
            <p className="mt-5 text-[14px] leading-relaxed text-ink2">{product.description}</p>
          )}

          {(product.variants || []).map((v) => (
            <div key={v.name} className="mt-5">
              <p className="label">{v.name}</p>
              <div className="flex flex-wrap gap-2">
                {(v.options || []).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setVariant((s) => ({ ...s, [v.name]: opt }))}
                    className={`chip ${variant[v.name] === opt ? 'chip-on' : ''}`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          ))}

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <p className="label">Quantity</p>
              <div className="inline-flex items-center rounded-full border border-line bg-white">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="grid h-10 w-10 place-items-center rounded-l-full text-lg text-ink2 hover:bg-sand"
                  aria-label="Decrease quantity"
                >
                  −
                </button>
                <span className="tnum w-10 text-center text-sm font-semibold">{qty}</span>
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.min(product.quantity || 99, q + 1))}
                  className="grid h-10 w-10 place-items-center rounded-r-full text-lg text-ink2 hover:bg-sand"
                  aria-label="Increase quantity"
                >
                  +
                </button>
              </div>
              {product.quantity > 0 && product.quantity <= 10 && (
                <p className="mt-1.5 text-[12px] text-warn">
                  Only {product.quantity} left in this cycle
                </p>
              )}
            </div>

            <div>
              <p className="label">Delivering to</p>
              <select
                value={area}
                onChange={(e) => setArea(e.target.value)}
                className="field"
                aria-label="Delivery area"
              >
                {COURIER_AREAS.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label} — {naira(courierRate(settings, a.value))}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4">
            <RateStrip
              rate={rate}
              unit={isCbm ? 'CBM' : 'kg'}
              note={
                isCbm
                  ? 'includes clearance'
                  : product.ship_type === 'sea'
                  ? `sea minimum ${settings?.sea_min_kg ?? 20} kg per shipment`
                  : `billed in ${settings?.billing_step_kg ?? 1} kg steps`
              }
            />
          </div>

          {calc && (
            <div className="mt-5">
              <PriceBreakdown
                item={calc.item}
                service={calc.service}
                shipping={calc.shipping}
                courier={calc.courier}
                total={calc.total}
                weight={isCbm ? null : calc.weight}
                lane={laneLabel(product.ship_type, product.origin, product.destination)}
                title="What you pay"
              />
              <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
                Shipping is charged on the actual weight of your item, rounded up to the next
                billing step. There is no estimate to adjust later and no top-up after checkout.
              </p>
            </div>
          )}

          {(() => {
            const c = consolidationLabel(quote);
            if (!c) return null;
            return (
              <div className="mt-4 rounded-xl2 border border-line bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[13px] font-semibold">Share a kilogram</p>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">
                      {c.members > 0
                        ? `${c.members} paid ${c.members === 1 ? 'order is' : 'orders are'} already sharing this route to ${COURIER_AREAS.find((a) => a.value === area)?.label || 'your city'}.`
                        : 'No one is sharing this route yet. You would be the first — the batch opens when you order.'}
                    </p>
                  </div>
                  <Badge tone="neutral">{c.stepKg} kg step</Badge>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-line bg-sand/60 px-3 py-2.5">
                    <p className="text-[10.5px] uppercase tracking-wider text-muted">On your own</p>
                    <p className="tnum mt-0.5 text-[15px] font-semibold">{naira(c.solo)}</p>
                  </div>
                  <div className="rounded-xl border border-line bg-sand/60 px-3 py-2.5">
                    <p className="text-[10.5px] uppercase tracking-wider text-muted">Sharing</p>
                    <p className="tnum mt-0.5 text-[15px] font-semibold">{naira(c.consolidated)}</p>
                  </div>
                </div>

                <p className="mt-2.5 text-[11.5px] leading-relaxed text-muted">
                  {c.hasSaving
                    ? `Sharing puts your freight at ${naira(c.consolidated)}, which is ${naira(c.saving)} below the solo price. If nobody else joins, you pay the solo price — nothing is lost by choosing to share.`
                    : 'Sharing costs the same as going alone right now, because your item already fills the billed kilogram. It only comes down when a lighter item joins you.'}
                </p>
              </div>
            );
          })()}

          <div className="mt-4 grid grid-cols-3 gap-2">
            {[
              ['Pay in full', 'No deposit, no balance'],
              ['Real landed cost', 'Shown before you pay'],
              ['Tracked', 'Status at every stage'],
            ].map(([t, s]) => (
              <div key={t} className="rounded-xl border border-line bg-white px-2.5 py-2.5 text-center">
                <p className="text-[11.5px] font-semibold leading-tight">{t}</p>
                <p className="mt-0.5 text-[10.5px] leading-tight text-muted">{s}</p>
              </div>
            ))}
          </div>

          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              disabled={soldOut}
              onClick={() => onAdd(false)}
              className="btn-ghost flex-1"
            >
              {added ? 'Added to cart' : 'Add to cart'}
            </button>
            <button
              type="button"
              disabled={soldOut}
              onClick={() => onAdd(true)}
              className="btn-primary flex-1"
            >
              Buy now
            </button>
          </div>

          {soldOut && (
            <div className="mt-3">
              <Notice tone="warn">
                This listing has sold out for the current cycle. It comes back when the admin
                restocks it for the next one.
              </Notice>
            </div>
          )}

          <div className="mt-7 rounded-xl2 border border-line bg-sand/50 p-4">
            <p className="mb-2.5 text-[13px] font-semibold">How this order works</p>
            <ol className="space-y-2 text-[12.5px] leading-relaxed text-ink2">
              <li className="flex gap-2.5">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white text-[11px] font-semibold">1</span>
                You pay the total shown above. We give you a reference code and our OPay account.
              </li>
              <li className="flex gap-2.5">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white text-[11px] font-semibold">2</span>
                We buy the item from the supplier and send you a purchase confirmation.
              </li>
              <li className="flex gap-2.5">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white text-[11px] font-semibold">3</span>
                It flies or sails on the next cycle for this route, then a courier brings it to
                your address.
              </li>
            </ol>
            <Link to="/how-it-works" className="mt-3 inline-block text-[12.5px] font-medium text-accent-dark hover:underline">
              Read the full process →
            </Link>
          </div>
        </div>
      </div>

      {/* Sticky buy bar — mobile only. On a phone the CTA otherwise sits
          below the whole price table, so the buy action is always one tap
          away. Hidden on lg where the inline buttons are already visible. */}
      {calc && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[10.5px] uppercase tracking-wider text-muted">Total landed</p>
              <p className="tnum text-[17px] font-semibold leading-tight">{naira(calc.total)}</p>
            </div>
            <button
              type="button"
              disabled={soldOut}
              onClick={() => onAdd(true)}
              className="btn-primary shrink-0 px-6"
            >
              {soldOut ? 'Sold out' : 'Buy now'}
            </button>
          </div>
        </div>
      )}
      {/* Spacer so the bar never covers the last block of content. */}
      {calc && <div className="h-20 lg:hidden" aria-hidden="true" />}
    </div>
  );
}
