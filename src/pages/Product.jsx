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

  const variantLabel = useMemo(
    () =>
      Object.entries(variant)
        .filter(([, v]) => v)
        .map(([k, v]) => `${k}: ${v}`)
        .join(' \u00b7 '),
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
            {product.ship_type === 'air' && <Badge tone="neutral">14\u201321 days</Badge>}
            {(product.ship_type === 'sea' || isCbm) && <Badge tone="neutral">2\u20133 months</Badge>}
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
            {isCbm ? `${Number(product.cbm || 0)} CBM` : kg(product.weight_kg)} \u00b7{' '}
            {isCbm ? 'charged by volume' : 'charged on actual weight, no rounding up'}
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
                  \u2212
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
                    {a.label} \u2014 {naira(courierRate(settings, a.value))}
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
                  : 'actual weight, no rounding'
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
                Shipping is charged on the actual weight of your item. There is no estimate to
                adjust later and no top-up after checkout.
              </p>
            </div>
          )}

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
              Read the full process \u2192
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
