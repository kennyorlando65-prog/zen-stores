import { Link } from 'react-router-dom';
import { useStore } from '../lib/store-context';

export default function Footer() {
  const { settings } = useStore();
  const wa = settings?.whatsapp_number || '';

  return (
    <footer className="mt-20 border-t border-line bg-sand/60">
      <div className="shell py-12">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="mb-3 flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-ink text-[15px] font-bold text-white">
                Z
              </span>
              <span className="text-[15px] font-semibold">Zen Stores</span>
            </div>
            <p className="max-w-[26ch] text-[13px] leading-relaxed text-muted">
              We buy from Pinduoduo for you. You pay the real item price, your real weight, and
              your share of clearance.
            </p>
          </div>

          <div>
            <p className="eyebrow mb-3">Shop</p>
            <ul className="space-y-2 text-[13px] text-ink2">
              <li><Link to="/" className="hover:text-ink">All products</Link></li>
              <li><Link to="/shipping" className="hover:text-ink">Shipping rates</Link></li>
              <li><Link to="/track" className="hover:text-ink">Track an order</Link></li>
            </ul>
          </div>

          <div>
            <p className="eyebrow mb-3">Help</p>
            <ul className="space-y-2 text-[13px] text-ink2">
              <li><Link to="/how-it-works" className="hover:text-ink">How it works</Link></li>
              <li><Link to="/refunds" className="hover:text-ink">Refund policy</Link></li>
              <li><Link to="/contact" className="hover:text-ink">Contact us</Link></li>
            </ul>
          </div>

          <div>
            <p className="eyebrow mb-3">Talk to us</p>
            <a
              href={`https://wa.me/${wa}`}
              target="_blank"
              rel="noreferrer noopener"
              className="btn-ghost btn-sm"
            >
              WhatsApp
            </a>
            <p className="mt-3 text-[12px] leading-relaxed text-muted">
              Mon\u2013Sat, 9am\u20136pm WAT. Send your payment receipt here.
            </p>
          </div>
        </div>

        <div className="divider my-8" />

        <div className="flex flex-col gap-3 text-[12px] text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>\u00a9 {new Date().getFullYear()} Zen Stores. Pre-order only \u2014 nothing is held in stock.</p>
          <p>
            Prices are in Naira. Freight is charged on actual weight, with no rounding up.
          </p>
        </div>
      </div>
    </footer>
  );
}
