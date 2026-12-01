import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth-context';
import { useStore } from '../lib/store-context';
import { naira, kg, laneLabel, ORDER_STATUS_LABEL, statusTone } from '../lib/pricing';
import { Badge, Spinner, Empty, Notice, Field, Tabs } from '../components/ui';
import ImageUploader from '../components/ImageUploader';

const TABS = [
  { value: 'products', label: 'My products' },
  { value: 'orders', label: 'My orders' },
  { value: 'referral', label: 'Referral' },
  { value: 'upload', label: 'Upload product' },
];

export default function Vendor() {
  const { user, profile, isVendor, loading: authLoading, signOut } = useAuth();
  const { categories, settings } = useStore();
  const nav = useNavigate();

  const [tab, setTab] = useState('products');
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [referrals, setReferrals] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      nav('/staff', { replace: true });
      return;
    }
    // A pending vendor has no dashboard yet. Send them back to the staff
    // door rather than bouncing them to /admin, which would loop.
    if (profile?.role === 'pending') {
      nav('/staff', { replace: true });
      return;
    }
    if (!isVendor) {
      nav('/admin', { replace: true });
      return;
    }
    let alive = true;
    (async () => {
      setLoading(true);
      const [p, o, r] = await Promise.all([
        supabase.from('products').select('*').eq('vendor_id', user.id).order('created_at', { ascending: false }),
        supabase
          .from('order_items')
          .select('*, orders(reference, status, created_at, full_name, total)')
          .eq('vendor_id', user.id)
          .order('id', { ascending: false }),
        supabase.from('referral_events').select('*').eq('referrer_id', user.id).order('created_at', { ascending: false }),
      ]);
      if (!alive) return;
      setProducts(p.data || []);
      setOrders(o.data || []);
      setReferrals(r.data || []);
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [user, isVendor, authLoading, nav, profile?.role]);

  const stats = useMemo(() => {
    const live = products.filter((p) => p.status === 'live').length;
    const pending = products.filter((p) => p.status === 'pending').length;
    const earned = referrals.reduce((s, r) => s + Number(r.amount || 0), 0);
    return { live, pending, earned, total: products.length };
  }, [products, referrals]);

  if (authLoading || loading) {
    return (
      <div className="shell grid min-h-[60vh] place-items-center">
        <Spinner className="h-6 w-6 text-muted" />
      </div>
    );
  }

  return (
    <div className="shell py-8 sm:py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-2">Vendor</p>
          <h1 className="h2">{profile?.full_name || 'Vendor dashboard'}</h1>
          <p className="mt-1 text-[12.5px] text-muted">{user.email}</p>
        </div>
        <div className="flex gap-2">
          <Link to="/" className="btn-ghost btn-sm">View store</Link>
          <button type="button" onClick={signOut} className="btn-quiet btn-sm">Sign out</button>
        </div>
      </div>

      <div className="mb-5">
        <Notice tone="warn" title="Use the Zen Stores Echan Mall account only">
          For every Zen Stores order, ship through the Zen Stores Echan Mall account. Using a
          different shipper breaks the shipment cycle and the weight calculation, and the order
          cannot be consolidated with the rest of the batch.
        </Notice>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          { label: 'Live products', value: stats.live },
          { label: 'Awaiting approval', value: stats.pending },
          { label: 'Total products', value: stats.total },
          { label: 'Referral earned', value: naira(stats.earned) },
        ].map((s) => (
          <div key={s.label} className="card p-4">
            <p className="text-[11px] uppercase tracking-wider text-muted">{s.label}</p>
            <p className="tnum mt-1 text-[19px] font-semibold">{s.value}</p>
          </div>
        ))}
      </div>

      <div className="mb-5">
        <Tabs tabs={TABS} value={tab} onChange={setTab} />
      </div>

      {tab === 'products' && <ProductsTab products={products} />}
      {tab === 'orders' && <OrdersTab orders={orders} />}
      {tab === 'referral' && <ReferralTab profile={profile} referrals={referrals} settings={settings} />}
      {tab === 'upload' && (
        <UploadTab
          categories={categories}
          vendorId={user.id}
          onDone={() => {
            setTab('products');
            supabase
              .from('products')
              .select('*')
              .eq('vendor_id', user.id)
              .order('created_at', { ascending: false })
              .then(({ data }) => setProducts(data || []));
          }}
        />
      )}
    </div>
  );
}

function ProductsTab({ products }) {
  if (products.length === 0) {
    return (
      <Empty
        title="No products yet"
        body="Upload your first product. It goes to the admin for approval before it appears in the store."
      />
    );
  }
  return (
    <div className="space-y-2.5">
      {products.map((p) => (
        <div key={p.id} className="card flex flex-wrap items-center gap-3 p-3.5">
          <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-sand">
            {p.images?.[0] ? <img src={p.images[0]} alt="" className="h-full w-full object-cover" /> : null}
          </div>
          <div className="min-w-0 flex-1">
            <p className="line-clamp-1 text-[13.5px] font-medium">{p.title}</p>
            <p className="mt-0.5 text-[11.5px] text-muted">
              Cost {naira(p.cost_price)} · your profit {naira(p.vendor_profit)} ·{' '}
              {p.ship_type === 'sea_cbm' ? `${p.cbm} CBM` : kg(p.weight_kg)} ·{' '}
              {laneLabel(p.ship_type, p.origin, p.destination)}
            </p>
            {p.ai_note && (
              <p className="mt-1 text-[11.5px] text-warn">AI note: {p.ai_note}</p>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <Badge
              tone={
                p.status === 'live' ? 'ok' : p.status === 'pending' ? 'warn' : p.status === 'rejected' ? 'bad' : 'neutral'
              }
            >
              {p.status === 'live' ? 'Live' : p.status === 'pending' ? 'Pending approval' : p.status}
            </Badge>
            <p className="tnum text-[13px] font-semibold">{naira(p.item_price)}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function OrdersTab({ orders }) {
  if (orders.length === 0) {
    return <Empty title="No orders yet" body="When a customer buys one of your products, it appears here." />;
  }
  return (
    <div className="table-wrap">
      <table className="tbl">
        <thead>
          <tr>
            <th>Order</th>
            <th>Product</th>
            <th>Customer</th>
            <th>Qty</th>
            <th>Amount</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id}>
              <td className="font-mono text-[12px]">{o.orders?.reference || '—'}</td>
              <td className="max-w-[220px]">
                <p className="line-clamp-1">{o.title}</p>
                {o.variant && <p className="text-[11.5px] text-muted">{o.variant}</p>}
              </td>
              <td className="text-muted">{o.orders?.full_name || '—'}</td>
              <td className="tnum">{o.qty}</td>
              <td className="tnum">{naira(o.line_total)}</td>
              <td>
                <Badge tone={statusTone(o.orders?.status)}>
                  {ORDER_STATUS_LABEL[o.orders?.status] || '—'}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReferralTab({ profile, referrals, settings }) {
  const [copied, setCopied] = useState(false);
  const code = profile?.referral_code || '';
  const link = `${window.location.origin}/?ref=${code}`;
  const total = referrals.reduce((s, r) => s + Number(r.amount || 0), 0);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="card p-5">
        <p className="text-[13px] font-semibold">Your referral code</p>
        <p className="mt-2 font-mono text-[22px] font-bold tracking-wider">{code || '—'}</p>
        <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
          You earn {naira(settings?.referral_commission_cap ?? 1000)} or the markup on the order,
          whichever is lower. The code stays attached to a customer for{' '}
          {settings?.referral_window_days ?? 30} days from their first click.
        </p>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              } catch {
                /* clipboard blocked */
              }
            }}
            className="btn-ghost btn-sm"
          >
            {copied ? 'Copied' : 'Copy link'}
          </button>
        </div>
        <p className="mt-3 break-all rounded-lg bg-sand px-3 py-2 font-mono text-[11px] text-ink2">
          {link}
        </p>
      </div>

      <div className="card p-5">
        <p className="text-[13px] font-semibold">Earnings</p>
        <p className="tnum mt-2 text-[26px] font-semibold">{naira(total)}</p>
        <p className="mt-1 text-[12px] text-muted">
          {referrals.length} referral order{referrals.length === 1 ? '' : 's'}
        </p>
        <div className="divider my-4" />
        {referrals.length === 0 ? (
          <p className="text-[12.5px] text-muted">No referral orders yet.</p>
        ) : (
          <div className="space-y-2">
            {referrals.slice(0, 8).map((r) => (
              <div key={r.id} className="flex items-baseline justify-between gap-3 text-[12.5px]">
                <span className="text-muted">
                  {new Date(r.created_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })}
                </span>
                <span className="tnum font-medium">{naira(r.amount)}</span>
              </div>
            ))}
          </div>
        )}
        <p className="mt-4 text-[11.5px] leading-relaxed text-muted">
          Payouts are handled on WhatsApp outside the site. This page only records what you have
          earned.
        </p>
      </div>
    </div>
  );
}

function UploadTab({ categories, vendorId, onDone }) {
  const [form, setForm] = useState({
    title: '',
    description: '',
    pinduoduo_url: '',
    cost_price: '',
    vendor_profit: '',
    weight_kg: '',
    cbm: '',
    ship_type: 'air',
    origin: 'gz',
    destination: 'lagos',
    category_id: '',
    quantity: '10',
  });
  const [images, setImages] = useState([]); // [{ url, path }]
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [ok, setOk] = useState(null);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setOk(null);
    setBusy(true);
    try {
      const payload = {
        vendor_id: vendorId,
        title: form.title.trim(),
        description: form.description.trim(),
        pinduoduo_url: form.pinduoduo_url.trim(),
        cost_price: Number(form.cost_price) || 0,
        vendor_profit: Number(form.vendor_profit) || 0,
        weight_kg: Number(form.weight_kg) || 0,
        cbm: form.ship_type === 'sea_cbm' ? Number(form.cbm) || 0 : null,
        ship_type: form.ship_type,
        origin: form.ship_type === 'sea_cbm' ? 'gz' : form.origin,
        destination: form.destination,
        category_id: form.category_id || null,
        images: images.map((i) => i.url),
        quantity: Number(form.quantity) || 0,
        status: 'pending',
        service_fee_pct: 20,
        item_price: 0,
      };

      const { data, error: err } = await supabase.from('products').insert(payload).select().single();
      if (err) throw err;

      // Ask the server to run the duplicate check. It is advisory only — the
      // admin still decides. A failure here must not block the upload.
      try {
        await supabase.functions.invoke('duplicate-check', {
          body: { product_id: data.id },
        });
      } catch {
        /* the admin will still see the listing in the queue */
      }

      setOk('Uploaded. It is in the admin review queue and will not appear in the store until it is approved.');
      setForm((f) => ({ ...f, title: '', description: '', pinduoduo_url: '', cost_price: '', vendor_profit: '', weight_kg: '', cbm: '' }));
      setImages([]);
      setTimeout(onDone, 1600);
    } catch (err) {
      setError(err.message || 'Could not upload the product.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="card max-w-2xl space-y-4 p-5">
      <div>
        <p className="text-[13px] font-semibold">Upload a product</p>
        <p className="mt-1 text-[12px] leading-relaxed text-muted">
          Give us the Pinduoduo link, the cost price and the weight. The admin sets the final
          customer price and approves the listing.
        </p>
      </div>

      {error && <Notice tone="bad">{error}</Notice>}
      {ok && <Notice tone="ok">{ok}</Notice>}

      <Field label="Product title" htmlFor="v-title">
        <input id="v-title" required value={form.title} onChange={set('title')} className="field" />
      </Field>

      <Field label="Pinduoduo link" htmlFor="v-url" hint="Paste the full product URL.">
        <input id="v-url" required value={form.pinduoduo_url} onChange={set('pinduoduo_url')} className="field" />
      </Field>

      <Field label="Description" htmlFor="v-desc">
        <textarea id="v-desc" rows={3} value={form.description} onChange={set('description')} className="field" />
      </Field>

      <ImageUploader
        value={images}
        onChange={setImages}
        pathPrefix={vendorId}
        removeFromStorage={false}
        disabled={busy}
        onError={setError}
        onNotice={setOk}
        onBusyChange={setUploading}
        hint="JPG, PNG or WebP, up to 5 MB each. Pick them from your phone gallery or your computer. The first photo is the main one."
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Cost price (₦)" htmlFor="v-cost">
          <input id="v-cost" required type="number" min="0" value={form.cost_price} onChange={set('cost_price')} className="field" />
        </Field>
        <Field label="Your desired profit (₦)" htmlFor="v-profit">
          <input id="v-profit" type="number" min="0" value={form.vendor_profit} onChange={set('vendor_profit')} className="field" />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category" htmlFor="v-cat">
          <select id="v-cat" value={form.category_id} onChange={set('category_id')} className="field">
            <option value="">Choose one</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Quantity for this cycle" htmlFor="v-qty">
          <input id="v-qty" type="number" min="0" value={form.quantity} onChange={set('quantity')} className="field" />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Route" htmlFor="v-type">
          <select id="v-type" value={form.ship_type} onChange={set('ship_type')} className="field">
            <option value="air">Air</option>
            <option value="sea">Sea</option>
            <option value="sea_cbm">Sea by CBM</option>
          </select>
        </Field>
        <Field label="Origin" htmlFor="v-origin">
          <select
            id="v-origin"
            value={form.origin}
            onChange={set('origin')}
            className="field"
            disabled={form.ship_type === 'sea_cbm'}
          >
            <option value="gz">Guangzhou</option>
            <option value="hk">Hong Kong</option>
          </select>
        </Field>
        <Field label="Destination" htmlFor="v-dest">
          <select id="v-dest" value={form.destination} onChange={set('destination')} className="field">
            <option value="lagos">Lagos</option>
            <option value="kano">Kano</option>
          </select>
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Weight (kg)" htmlFor="v-weight" hint="Weigh the item as it ships.">
          <input id="v-weight" required type="number" step="0.01" min="0" value={form.weight_kg} onChange={set('weight_kg')} className="field" />
        </Field>
        {form.ship_type === 'sea_cbm' && (
          <Field label="Volume (CBM)" htmlFor="v-cbm">
            <input id="v-cbm" type="number" step="0.01" min="0" value={form.cbm} onChange={set('cbm')} className="field" />
          </Field>
        )}
      </div>

      <button type="submit" disabled={busy || uploading} className="btn-dark w-full">
        {busy ? <><Spinner /> Uploading…</> : 'Submit for approval'}
      </button>
    </form>
  );
}
