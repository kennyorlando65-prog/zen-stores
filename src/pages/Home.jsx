import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useStore } from '../lib/store-context';
import { naira, kg, laneLabel, ratePerKg } from '../lib/pricing';
import ProductCard from '../components/ProductCard';
import CycleBanner from '../components/CycleBanner';
import { SectionHead, Spinner, Empty, Notice } from '../components/ui';

const SORTS = [
  { value: 'new', label: 'Newest' },
  { value: 'low', label: 'Price: low to high' },
  { value: 'high', label: 'Price: high to low' },
  { value: 'light', label: 'Lightest first' },
];

export default function Home() {
  const { settings, categories, loading: storeLoading } = useStore();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [lane, setLane] = useState('all');
  const [sort, setSort] = useState('new');
  const [email, setEmail] = useState('');
  const [joined, setJoined] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      const { data, error: e } = await supabase
        .from('products')
        .select('*')
        .eq('status', 'live')
        .order('created_at', { ascending: false });
      if (!alive) return;
      if (e) setError(e.message);
      else setProducts(data || []);
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const filtered = useMemo(() => {
    let list = products;
    if (cat !== 'all') list = list.filter((p) => p.category_id === cat);
    if (lane === 'air') list = list.filter((p) => p.ship_type === 'air');
    if (lane === 'sea') list = list.filter((p) => p.ship_type === 'sea' || p.ship_type === 'sea_cbm');
    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(needle) ||
          (p.description || '').toLowerCase().includes(needle)
      );
    }
    const sorted = [...list];
    if (sort === 'low') sorted.sort((a, b) => a.item_price - b.item_price);
    if (sort === 'high') sorted.sort((a, b) => b.item_price - a.item_price);
    if (sort === 'light') sorted.sort((a, b) => a.weight_kg - b.weight_kg);
    return sorted;
  }, [products, cat, lane, q, sort]);

  const featured = products.slice(0, 4);
  const airRate = settings ? ratePerKg(settings, 'air', 'gz', 'lagos') : 0;

  if (storeLoading) {
    return (
      <div className="shell grid min-h-[60vh] place-items-center">
        <Spinner className="h-6 w-6 text-muted" />
      </div>
    );
  }

  return (
    <div>
      <section className="shell pt-8 sm:pt-12">
        <div className="grid items-center gap-8 lg:grid-cols-[1.05fr_0.95fr]">
          <div>
            <p className="eyebrow mb-3">Pre-order \u00b7 Pinduoduo \u2192 Nigeria</p>
            <h1 className="h1">
              We buy from Pinduoduo
              <br />
              <span className="text-muted">for you.</span>
            </h1>
            <p className="mt-4 max-w-[46ch] text-[15px] leading-relaxed text-ink2">
              You pay the real item price, your real weight, and your share of clearance. No
              agent, no minimum order, no surprise duty.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <a href="#catalogue" className="btn-primary">
                Browse the catalogue
              </a>
              <Link to="/how-it-works" className="btn-ghost">
                How it works
              </Link>
            </div>

            <dl className="mt-8 grid max-w-md grid-cols-3 gap-4 border-t border-line pt-5">
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-muted">Air freight</dt>
                <dd className="tnum mt-1 text-[15px] font-semibold">{naira(airRate)}/kg</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-muted">Air transit</dt>
                <dd className="mt-1 text-[15px] font-semibold">14\u201321 days</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-muted">Service fee</dt>
                <dd className="mt-1 text-[15px] font-semibold">
                  {settings?.default_service_fee_pct ?? 20}% of cost
                </dd>
              </div>
            </dl>
          </div>

          <div className="relative">
            <div className="overflow-hidden rounded-[26px] border border-line bg-sand">
              <img
                src="https://static.teamily.ai/sites/9edac65b-53dc-48b1-816f-92094a42b49e/images/zen_product_shots_v6/zen_product_shots.png"
                alt="Wireless over-ear headphones"
                className="aspect-[4/3] w-full object-cover"
              />
            </div>
            <div className="absolute -bottom-4 left-4 right-4 rounded-xl2 border border-line bg-white/95 p-3.5 shadow-lift backdrop-blur sm:left-6 sm:right-auto sm:w-[290px]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Every price, itemised
              </p>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink2">
                Item + service fee + shipping + courier. The four lines always add up to the total
                you pay.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="shell mt-12">
        <CycleBanner />
      </section>

      <section id="catalogue" className="shell mt-10 scroll-mt-20">
        <SectionHead
          eyebrow="Catalogue"
          title="What we can buy for you"
          body="Nothing here is held in stock. Each listing is bought from the supplier after you pay, then shipped on the next cycle for its route."
        />

        <div className="mb-6 space-y-3">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <svg
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.7" />
                <path d="m16 16 4 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
              </svg>
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search the catalogue"
                className="field pl-10"
                aria-label="Search products"
              />
            </div>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="field sm:w-[190px]"
              aria-label="Sort products"
            >
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
            <button
              type="button"
              onClick={() => setLane('all')}
              className={`chip shrink-0 ${lane === 'all' ? 'chip-on' : ''}`}
            >
              All routes
            </button>
            <button
              type="button"
              onClick={() => setLane('air')}
              className={`chip shrink-0 ${lane === 'air' ? 'chip-on' : ''}`}
            >
              Air \u00b7 14\u201321 days
            </button>
            <button
              type="button"
              onClick={() => setLane('sea')}
              className={`chip shrink-0 ${lane === 'sea' ? 'chip-on' : ''}`}
            >
              Sea \u00b7 2\u20133 months
            </button>
            <span className="mx-1 hidden w-px shrink-0 self-stretch bg-line sm:block" />
            <button
              type="button"
              onClick={() => setCat('all')}
              className={`chip shrink-0 ${cat === 'all' ? 'chip-on' : ''}`}
            >
              All categories
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCat(c.id)}
                className={`chip shrink-0 ${cat === c.id ? 'chip-on' : ''}`}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <Notice tone="bad" title="Could not load the catalogue">
            {error}
          </Notice>
        )}

        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="animate-pulse overflow-hidden rounded-xl2 border border-line bg-white">
                <div className="aspect-square bg-sand" />
                <div className="space-y-2 p-3.5">
                  <div className="h-3 w-4/5 rounded bg-sand" />
                  <div className="h-3 w-2/5 rounded bg-sand" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <Empty
            title="Nothing matches that"
            body="Try a different search term, or clear the filters to see the whole catalogue."
            action={
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => {
                  setQ('');
                  setCat('all');
                  setLane('all');
                }}
              >
                Clear filters
              </button>
            }
          />
        ) : (
          <>
            <p className="mb-3 text-[12.5px] text-muted">
              {filtered.length} product{filtered.length === 1 ? '' : 's'}
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {filtered.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </>
        )}
      </section>

      <section className="shell mt-16">
        <div className="rounded-[26px] border border-line bg-white p-6 sm:p-9">
          <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <p className="eyebrow mb-2">The maths</p>
              <h2 className="h2">Four lines. That is the whole price.</h2>
              <p className="mt-3 text-sm leading-relaxed text-muted">
                We do not round your weight up, and we do not add a fee at the end. What you see
                on the product page is what you pay at checkout.
              </p>
              <Link to="/how-it-works" className="btn-ghost btn-sm mt-5">
                Read the full explanation
              </Link>
            </div>

            <div className="rounded-xl2 border border-line bg-cream p-5">
              <p className="mb-3 text-[12px] font-semibold uppercase tracking-wider text-muted">
                Worked example \u00b7 phone holder, 0.3 kg, Air GZ \u2192 Lagos
              </p>
              <div className="divide-y divide-line/70">
                <div className="prow">
                  <span className="text-ink2">Item</span>
                  <span className="tnum">{naira(12500)}</span>
                </div>
                <div className="prow">
                  <span className="text-ink2">Service fee</span>
                  <span className="tnum">{naira(2500)}</span>
                </div>
                <div className="prow">
                  <span className="text-ink2">
                    Shipping <span className="text-[12px] text-muted">0.3 kg \u00d7 {naira(airRate)}</span>
                  </span>
                  <span className="tnum">{naira(5145)}</span>
                </div>
                <div className="prow">
                  <span className="text-ink2">Local courier \u00b7 Lagos Mainland</span>
                  <span className="tnum">{naira(1605)}</span>
                </div>
              </div>
              <div className="prow-total mt-1">
                <span>Total to pay</span>
                <span className="tnum text-[18px]">{naira(21750)}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {featured.length > 0 && (
        <section className="shell mt-16">
          <SectionHead
            eyebrow="Popular this cycle"
            title="Good first orders"
            body="Light, cheap and easy to ship \u2014 the kind of thing that makes a first pre-order painless."
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {featured.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      <section className="shell mt-16">
        <div className="rounded-[26px] bg-ink px-6 py-10 text-white sm:px-10">
          <div className="grid items-center gap-6 lg:grid-cols-[1.1fr_0.9fr]">
            <div>
              <h2 className="text-[24px] font-semibold leading-tight tracking-[-0.015em] sm:text-[30px]">
                Get told when the next cycle opens
              </h2>
              <p className="mt-2 max-w-[46ch] text-sm leading-relaxed text-white/70">
                One email per cycle. The cut-off date, the routes that are open, and anything new
                in the catalogue. Nothing else.
              </p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (email.trim()) setJoined(true);
              }}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@email.com"
                className="w-full rounded-full border border-white/20 bg-white/10 px-4 py-3 text-sm text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none"
                aria-label="Email address"
              />
              <button type="submit" className="btn bg-white text-ink hover:bg-white/90">
                {joined ? 'Added' : 'Notify me'}
              </button>
            </form>
          </div>
          {joined && (
            <p className="mt-3 text-[12.5px] text-white/60">
              Saved on this device. Email delivery is switched on once the sending service is
              connected.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
