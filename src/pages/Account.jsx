import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth-context';
import { naira, ORDER_STATUS_LABEL, statusTone } from '../lib/pricing';
import { Badge, Spinner, Empty, Notice } from '../components/ui';

export default function Account() {
  const { user, profile, loading: authLoading, signOut } = useAuth();
  const nav = useNavigate();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      nav('/signin', { replace: true });
      return;
    }
    let alive = true;
    (async () => {
      setLoading(true);
      const { data } = await supabase
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false });
      if (alive) {
        setOrders(data || []);
        setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [user, authLoading, nav]);

  if (authLoading || loading) {
    return (
      <div className="shell grid min-h-[60vh] place-items-center">
        <Spinner className="h-6 w-6 text-muted" />
      </div>
    );
  }

  return (
    <div className="shell py-8 sm:py-12">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-2">Account</p>
          <h1 className="h2">{profile?.full_name || user.email}</h1>
          <p className="mt-1 text-[12.5px] text-muted">{user.email}</p>
        </div>
        <div className="flex gap-2">
          <Link to="/track" className="btn-ghost btn-sm">Track by reference</Link>
          <button type="button" onClick={signOut} className="btn-quiet btn-sm">Sign out</button>
        </div>
      </div>

      {profile?.referral_code && (
        <div className="mb-5">
          <Notice tone="neutral" title="Your referral code">
            Share <span className="font-mono font-semibold">{profile.referral_code}</span> \u2014 you
            earn \u20a61,000 or the markup on the order, whichever is lower.
          </Notice>
        </div>
      )}

      <h2 className="h3 mb-3">Your orders</h2>

      {orders.length === 0 ? (
        <Empty
          title="No orders yet"
          body="Once you place a pre-order it shows up here with its status and receipt."
          action={<Link to="/" className="btn-primary btn-sm">Browse the catalogue</Link>}
        />
      ) : (
        <div className="space-y-2.5">
          {orders.map((o) => (
            <Link
              key={o.id}
              to={`/order/${o.reference}`}
              className="card flex flex-wrap items-center justify-between gap-3 p-4 transition-shadow hover:shadow-lift"
            >
              <div>
                <p className="font-mono text-[13px] font-semibold">{o.reference}</p>
                <p className="mt-0.5 text-[11.5px] text-muted">
                  {new Date(o.created_at).toLocaleDateString('en-NG', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Badge tone={statusTone(o.status)}>{ORDER_STATUS_LABEL[o.status]}</Badge>
                <p className="tnum text-[14px] font-semibold">{naira(o.total)}</p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
