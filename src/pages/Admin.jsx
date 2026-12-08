import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth-context';
import { useStore } from '../lib/store-context';
import { naira, ORDER_STATUS_LABEL, statusTone } from '../lib/pricing';
import { Badge, Spinner, Empty, Notice, Tabs } from '../components/ui';

import Approvals from './admin/Approvals';
import Products from './admin/Products';
import Orders from './admin/Orders';
import Payments from './admin/Payments';
import Settings from './admin/Settings';
import Cycles from './admin/Cycles';
import Vendors from './admin/Vendors';
import Customers from './admin/Customers';
import Danger from './admin/Danger';

const TABS = [
  { value: 'overview', label: 'Overview' },
  { value: 'approvals', label: 'Approvals' },
  { value: 'products', label: 'Products' },
  { value: 'orders', label: 'Orders' },
  { value: 'customers', label: 'Customers' },
  { value: 'payments', label: 'Payments' },
  { value: 'cycles', label: 'Cycles' },
  { value: 'vendors', label: 'Vendors' },
  { value: 'settings', label: 'Settings' },
  { value: 'danger', label: 'Data' },
];

export default function Admin() {
  const { user, profile, isAdmin, loading: authLoading, signOut } = useAuth();
  const { settings, reload: reloadStore } = useStore();
  const nav = useNavigate();

  const [tab, setTab] = useState('overview');
  const [counts, setCounts] = useState({ pending: 0, awaiting: 0, review: 0 });
  const [recent, setRecent] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadCounts = async () => {
    const [p, o, pay] = await Promise.all([
      supabase.from('products').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('orders').select('id', { count: 'exact', head: true }).in('status', ['awaiting_payment', 'part_payment']),
      supabase.from('payments').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    ]);
    setCounts({ pending: p.count || 0, awaiting: o.count || 0, review: pay.count || 0 });
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      nav('/staff', { replace: true });
      return;
    }
    // A pending vendor is not an admin and has no dashboard; send them to the
    // staff door instead of /vendor, which would loop.
    if (profile?.role === 'pending') {
      nav('/staff', { replace: true });
      return;
    }
    if (!isAdmin) {
      nav('/vendor', { replace: true });
      return;
    }
    let alive = true;
    (async () => {
      setLoading(true);
      await loadCounts();
      const { data } = await supabase
        .from('admin_actions')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(12);
      if (!alive) return;
      setRecent(data || []);
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [user, isAdmin, authLoading, nav, profile?.role]);

  const tabs = useMemo(
    () =>
      TABS.map((t) =>
        t.value === 'approvals'
          ? { ...t, count: counts.pending || undefined }
          : t.value === 'orders'
          ? { ...t, count: counts.awaiting || undefined }
          : t.value === 'payments'
          ? { ...t, count: counts.review || undefined }
          : t
      ),
    [counts]
  );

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
          <p className="eyebrow mb-2">Admin</p>
          <h1 className="h2">Zen Stores control room</h1>
          <p className="mt-1 text-[12.5px] text-muted">{user.email}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={settings?.store_open ? 'ok' : 'warn'}>
            {settings?.store_open ? 'Store is live' : 'Store closed'}
          </Badge>
          <Link to="/" className="btn-ghost btn-sm">View store</Link>
          <button type="button" onClick={signOut} className="btn-quiet btn-sm">Sign out</button>
        </div>
      </div>

      {profile?.must_change_password && (
        <div className="mb-5">
          <Notice tone="warn" title="Change your password">
            This account still has the temporary password it was created with.{' '}
            <Link to="/staff/password" className="font-semibold underline">
              Set a new one now
            </Link>
            .
          </Notice>
        </div>
      )}

      <div className="mb-6">
        <Tabs tabs={tabs} value={tab} onChange={setTab} />
      </div>

      {tab === 'overview' && (
        <Overview counts={counts} recent={recent} settings={settings} onGo={setTab} />
      )}
      {tab === 'approvals' && <Approvals onChanged={loadCounts} />}
      {tab === 'products' && <Products onChanged={loadCounts} />}
      {tab === 'orders' && <Orders onChanged={loadCounts} />}
      {tab === 'customers' && <Customers />}
      {tab === 'payments' && <Payments onChanged={loadCounts} />}
      {tab === 'cycles' && <Cycles />}
      {tab === 'vendors' && <Vendors />}
      {tab === 'settings' && <Settings onSaved={reloadStore} />}
      {tab === 'danger' && <Danger onChanged={reloadStore} />}
    </div>
  );
}

function Overview({ counts, recent, settings, onGo }) {
  const cards = [
    { label: 'Products awaiting approval', value: counts.pending, tab: 'approvals' },
    { label: 'Orders awaiting payment', value: counts.awaiting, tab: 'orders' },
    { label: 'Payments to review', value: counts.review, tab: 'payments' },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-2.5 sm:grid-cols-3">
        {cards.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={() => onGo(c.tab)}
            className="card p-4 text-left transition-shadow hover:shadow-lift"
          >
            <p className="text-[11px] uppercase tracking-wider text-muted">{c.label}</p>
            <p className="tnum mt-1.5 text-[26px] font-semibold">{c.value}</p>
            <p className="mt-1 text-[11.5px] text-accent-dark">Open →</p>
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <p className="mb-3 text-[13px] font-semibold">Store state</p>
          <dl className="space-y-2.5 text-[13px]">
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Storefront</dt>
              <dd className="font-medium">{settings?.store_open ? 'Open' : 'Not open yet'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Payment provider</dt>
              <dd className="font-medium capitalize">{settings?.payment_provider}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Air GZ → Lagos</dt>
              <dd className="tnum font-medium">{naira(settings?.air_gz_lagos)}/kg</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Service fee</dt>
              <dd className="font-medium">{settings?.default_service_fee_pct}%</dd>
            </div>
          </dl>
          <button type="button" onClick={() => onGo('settings')} className="btn-ghost btn-sm mt-4">
            Edit settings
          </button>
        </div>

        <div className="card p-5">
          <p className="mb-3 text-[13px] font-semibold">Recent admin actions</p>
          {recent.length === 0 ? (
            <p className="text-[12.5px] text-muted">Nothing logged yet.</p>
          ) : (
            <ul className="space-y-2.5">
              {recent.map((a) => (
                <li key={a.id} className="flex items-baseline justify-between gap-3 text-[12.5px]">
                  <span className="min-w-0">
                    <span className="font-medium">{a.action}</span>
                    {a.entity && <span className="text-muted"> · {a.entity}</span>}
                  </span>
                  <span className="shrink-0 text-[11px] text-muted">
                    {new Date(a.created_at).toLocaleString('en-NG', {
                      day: 'numeric',
                      month: 'short',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
