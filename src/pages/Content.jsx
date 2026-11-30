import { Link } from 'react-router-dom';
import { useStore } from '../lib/store-context';
import { naira, ratePerKg, ratePerCbm } from '../lib/pricing';
import { SectionHead } from '../components/ui';

export function HowItWorks() {
  const { settings } = useStore();
  const air = settings ? ratePerKg(settings, 'air', 'gz', 'lagos') : 0;

  const steps = [
    {
      n: '01',
      title: 'You pick a product and pay',
      body: 'The product page shows the item price, the service fee, the shipping for its actual weight, and the local courier for your zone. Those four lines are the total. Nothing is added later.',
    },
    {
      n: '02',
      title: 'We buy it from the supplier',
      body: 'We place the order on Pinduoduo with our own account. When it is bought, you get an email saying so \u2014 and from that point the item is no longer refundable, because the supplier is already shipping it.',
    },
    {
      n: '03',
      title: 'It goes to our China warehouse',
      body: 'The supplier delivers to our consolidation warehouse. Your parcel is checked in and assigned to the next cycle for its route.',
    },
    {
      n: '04',
      title: 'It flies or sails',
      body: 'Air takes 14\u201321 days. Sea takes 2\u20133 months and is only offered on products the admin has marked as sea-eligible. A product never switches route after you order.',
    },
    {
      n: '05',
      title: 'Clearance and local delivery',
      body: 'Your share of clearance is already in the shipping line. Once it lands, a courier brings it to the address you gave \u2014 charged once per order, not per parcel.',
    },
  ];

  return (
    <div className="shell py-10 sm:py-14">
      <div className="max-w-2xl">
        <p className="eyebrow mb-2">How it works</p>
        <h1 className="h1 mb-4">A pre-order, not a shop</h1>
        <p className="text-[15px] leading-relaxed text-ink2">
          Nothing on this site is held in stock. Every listing is bought from the supplier after
          you pay, then shipped on the next cycle for its route. That is why the prices are what
          they are, and why the timeline is measured in weeks rather than days.
        </p>
      </div>

      <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {steps.map((s) => (
          <div key={s.n} className="card p-5">
            <p className="font-mono text-[11px] font-semibold text-accent">{s.n}</p>
            <p className="mt-2 text-[15px] font-semibold leading-snug">{s.title}</p>
            <p className="mt-2 text-[13px] leading-relaxed text-muted">{s.body}</p>
          </div>
        ))}
      </div>

      <div className="mt-12 grid gap-6 lg:grid-cols-2">
        <div className="card p-6">
          <h2 className="h3 mb-3">The four lines of every price</h2>
          <dl className="space-y-3 text-[13px] leading-relaxed">
            <div>
              <dt className="font-semibold">Item</dt>
              <dd className="text-muted">
                What the supplier charges, converted to Naira at the rate the admin has set. The
                admin sets the final customer price, so this is the number you actually pay.
              </dd>
            </div>
            <div>
              <dt className="font-semibold">Service fee</dt>
              <dd className="text-muted">
                A percentage of the cost price \u2014 {settings?.default_service_fee_pct ?? 20}% by
                default. This is what we charge for buying, checking and handling the item.
              </dd>
            </div>
            <div>
              <dt className="font-semibold">Shipping</dt>
              <dd className="text-muted">
                Actual weight \u00d7 the rate for your route. No rounding up to the next kilogram. CBM
                products are charged by volume instead, and the full amount is shown on the product
                page before you check out.
              </dd>
            </div>
            <div>
              <dt className="font-semibold">Local courier</dt>
              <dd className="text-muted">
                A flat fee by zone, charged once per order. If your order ships in two batches, the
                courier is still charged once.
              </dd>
            </div>
          </dl>
        </div>

        <div className="card p-6">
          <h2 className="h3 mb-3">Worked example</h2>
          <p className="mb-4 text-[13px] leading-relaxed text-muted">
            A phone holder, 0.3 kg, flying Guangzhou to Lagos, delivered to Lagos Mainland.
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
                Shipping <span className="text-[12px] text-muted">0.3 kg \u00d7 {naira(air)}</span>
              </span>
              <span className="tnum">{naira(5145)}</span>
            </div>
            <div className="prow">
              <span className="text-ink2">Local courier</span>
              <span className="tnum">{naira(1605)}</span>
            </div>
          </div>
          <div className="prow-total mt-1">
            <span>Total to pay</span>
            <span className="tnum text-[18px]">{naira(21750)}</span>
          </div>
          <p className="mt-4 text-[12px] leading-relaxed text-muted">
            The same arithmetic runs on every product page, in the cart, at checkout and on your
            order page. If the numbers ever disagree, the server's number is the one that counts.
          </p>
        </div>
      </div>

      <div className="mt-12">
        <SectionHead
          eyebrow="Two routes"
          title="Air or sea \u2014 never both in one parcel"
          body="A product belongs to one route. If your cart has items from Guangzhou and Hong Kong, they travel as two separate shipments and are charged separately. The courier is still charged once."
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="card p-5">
            <p className="text-[15px] font-semibold">Air</p>
            <p className="mt-1 text-[12.5px] text-muted">14\u201321 days \u00b7 the default</p>
            <p className="mt-3 text-[13px] leading-relaxed text-muted">
              Flies from Guangzhou or Hong Kong to Lagos or Kano. Charged per kilogram of actual
              weight. Best for anything you want within a month.
            </p>
          </div>
          <div className="card p-5">
            <p className="text-[15px] font-semibold">Sea</p>
            <p className="mt-1 text-[12.5px] text-muted">2\u20133 months \u00b7 selected products only</p>
            <p className="mt-3 text-[13px] leading-relaxed text-muted">
              Cheaper per kilogram, much slower. Has a {settings?.sea_min_kg ?? 20} kg minimum per
              shipment. Only offered on products the admin has marked as sea-eligible.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-12 rounded-[26px] bg-ink px-6 py-9 text-white sm:px-9">
        <h2 className="text-[22px] font-semibold leading-tight sm:text-[26px]">
          What we will never do
        </h2>
        <ul className="mt-4 grid gap-2.5 text-[13px] leading-relaxed text-white/75 sm:grid-cols-2">
          <li>\u00b7 Ask you to pay a different account than the one on your order page.</li>
          <li>\u00b7 Add a fee after you have paid.</li>
          <li>\u00b7 Round your weight up to the next kilogram.</li>
          <li>\u00b7 Substitute a different item if yours is out of stock \u2014 you get a full refund.</li>
        </ul>
        <Link to="/" className="btn mt-6 bg-white text-ink hover:bg-white/90">
          Browse the catalogue
        </Link>
      </div>
    </div>
  );
}

export function ShippingRates() {
  const { settings, cycles } = useStore();
  if (!settings) return null;

  const airRows = [
    { label: 'Guangzhou \u2192 Lagos', rate: settings.air_gz_lagos },
    { label: 'Hong Kong \u2192 Lagos', rate: settings.air_hk_lagos },
    { label: 'Guangzhou \u2192 Kano', rate: settings.air_gz_kano },
    { label: 'Hong Kong \u2192 Kano', rate: settings.air_hk_kano },
  ];

  const seaRows = [
    { label: 'Sea \u2192 Lagos', rate: settings.sea_lagos },
    { label: 'Sea \u2192 Kano', rate: settings.sea_kano },
  ];

  return (
    <div className="shell py-10 sm:py-14">
      <div className="max-w-2xl">
        <p className="eyebrow mb-2">Shipping</p>
        <h1 className="h1 mb-4">Rates, in full</h1>
        <p className="text-[15px] leading-relaxed text-ink2">
          These are the rates the admin has set right now. They are charged on actual weight with
          no rounding up. If a rate changes, the new rate applies to orders placed after the change
          \u2014 never to an order you have already paid for.
        </p>
      </div>

      <div className="mt-9 grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="h3 mb-1">Air freight</h2>
          <p className="mb-4 text-[12.5px] text-muted">14\u201321 days \u00b7 charged per kilogram</p>
          <div className="divide-y divide-line/70">
            {airRows.map((r) => (
              <div key={r.label} className="prow">
                <span className="text-ink2">{r.label}</span>
                <span className="tnum font-medium">{naira(r.rate)} / kg</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <h2 className="h3 mb-1">Sea freight</h2>
          <p className="mb-4 text-[12.5px] text-muted">
            2\u20133 months \u00b7 {settings.sea_min_kg} kg minimum per shipment
          </p>
          <div className="divide-y divide-line/70">
            {seaRows.map((r) => (
              <div key={r.label} className="prow">
                <span className="text-ink2">{r.label}</span>
                <span className="tnum font-medium">{naira(r.rate)} / kg</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
            Sea is only offered on products the admin has marked as sea-eligible. If your sea
            shipment weighs less than the minimum, the minimum is what is charged.
          </p>
        </div>

        <div className="card p-5">
          <h2 className="h3 mb-1">Sea by volume (CBM)</h2>
          <p className="mb-4 text-[12.5px] text-muted">
            For bulky items \u00b7 charged per cubic metre, clearance included
          </p>
          <div className="divide-y divide-line/70">
            <div className="prow">
              <span className="text-ink2">Lagos</span>
              <span className="tnum font-medium">{naira(ratePerCbm(settings, 'lagos'))} / CBM</span>
            </div>
            <div className="prow">
              <span className="text-ink2">Kano</span>
              <span className="tnum font-medium">{naira(ratePerCbm(settings, 'kano'))} / CBM</span>
            </div>
          </div>
          <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
            CBM products are sea-only \u2014 air is not available for them. The full shipping cost is
            shown on the product page before you check out.
          </p>
        </div>

        <div className="card p-5">
          <h2 className="h3 mb-1">Local courier</h2>
          <p className="mb-4 text-[12.5px] text-muted">Charged once per order, not per batch</p>
          <div className="divide-y divide-line/70">
            <div className="prow">
              <span className="text-ink2">Lagos Mainland</span>
              <span className="tnum font-medium">{naira(settings.courier_lagos_mainland)}</span>
            </div>
            <div className="prow">
              <span className="text-ink2">Lagos Island / Lekki</span>
              <span className="tnum font-medium">{naira(settings.courier_lagos_island)}</span>
            </div>
            <div className="prow">
              <span className="text-ink2">Kano</span>
              <span className="tnum font-medium">{naira(settings.courier_kano)}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-10">
        <h2 className="h3 mb-3">Open cycles</h2>
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Cycle</th>
                <th>Route</th>
                <th>Cut-off</th>
                <th>Transit</th>
              </tr>
            </thead>
            <tbody>
              {cycles.map((c) => (
                <tr key={c.id}>
                  <td className="font-medium">{c.label}</td>
                  <td className="text-muted">
                    {c.ship_type === 'air' ? 'Air' : c.ship_type === 'sea' ? 'Sea' : 'Sea by CBM'}
                  </td>
                  <td className="tnum">
                    {new Date(c.cutoff_date + 'T23:59:59').toLocaleDateString('en-NG', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </td>
                  <td className="text-muted">
                    {c.eta_days_min}\u2013{c.eta_days_max} days
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function Refunds() {
  return (
    <div className="shell py-10 sm:py-14">
      <div className="max-w-2xl">
        <p className="eyebrow mb-2">Refunds</p>
        <h1 className="h1 mb-4">The refund rule, in one paragraph</h1>
        <p className="text-[15px] leading-relaxed text-ink2">
          You get a full refund of everything you paid \u2014 including the service fee \u2014 if the item
          has not yet been bought from the supplier. Once it has been bought and the supplier is
          shipping it, there is no refund. If the item turns out to be out of stock after you paid,
          you get a full refund and the listing is marked unavailable. If the wrong item arrives, or
          it arrives damaged, send us photos within 48 hours and we will either refund the item
          price or replace it on the next batch \u2014 your choice.
        </p>
      </div>

      <div className="mt-9 grid gap-3 sm:grid-cols-2">
        <div className="card p-5">
          <p className="text-[15px] font-semibold">Before we buy it</p>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            Full refund of the item, the service fee, the shipping and the courier. Ask us on
            WhatsApp with your reference code and we will process it.
          </p>
        </div>
        <div className="card p-5">
          <p className="text-[15px] font-semibold">After we buy it</p>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            No refund. The supplier is already shipping the item and the money has left. You get an
            email the moment the status changes, so you always know which side of the line you are
            on.
          </p>
        </div>
        <div className="card p-5">
          <p className="text-[15px] font-semibold">Out of stock after payment</p>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            Full refund, no substitutes. We do not swap your item for something similar.
          </p>
        </div>
        <div className="card p-5">
          <p className="text-[15px] font-semibold">Wrong or damaged on arrival</p>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            Photos within 48 hours of delivery. We refund the item price or replace it on the next
            batch \u2014 whichever you prefer.
          </p>
        </div>
      </div>

      <div className="mt-8 rounded-xl2 border border-line bg-sand/60 p-5">
        <p className="text-[13px] font-semibold">Where refunds go</p>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
          Only back to the account you paid from \u2014 or to the third party's account if someone else
          paid for you. We never send a refund to bank details typed into a form. Every refund is
          logged with its date, amount, account and a transfer screenshot.
        </p>
      </div>
    </div>
  );
}

export function Contact() {
  const { settings } = useStore();
  const wa = settings?.whatsapp_number || '';

  return (
    <div className="shell py-10 sm:py-14">
      <div className="max-w-2xl">
        <p className="eyebrow mb-2">Contact</p>
        <h1 className="h1 mb-4">Talk to a person</h1>
        <p className="text-[15px] leading-relaxed text-ink2">
          WhatsApp is the fastest way to reach us \u2014 it is also where you send your payment receipt.
          Quote your reference code and we can find your order immediately.
        </p>
      </div>

      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        <a
          href={`https://wa.me/${wa}`}
          target="_blank"
          rel="noreferrer noopener"
          className="card flex items-center justify-between p-5 transition-shadow hover:shadow-lift"
        >
          <div>
            <p className="text-[15px] font-semibold">WhatsApp</p>
            <p className="mt-1 text-[12.5px] text-muted">Mon\u2013Sat, 9am\u20136pm WAT</p>
          </div>
          <span className="text-accent">\u2192</span>
        </a>
        <div className="card p-5">
          <p className="text-[15px] font-semibold">Payment account</p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
            {settings?.opay_bank} \u00b7 {settings?.opay_account_name}
            <br />
            <span className="font-mono">{settings?.opay_account_number}</span>
          </p>
        </div>
      </div>

      <div className="mt-6 rounded-xl2 border border-[#F3DFBB] bg-[#FDF3E3] p-5">
        <p className="text-[13px] font-semibold text-[#7A4A08]">One thing to check, always</p>
        <p className="mt-1.5 text-[13px] leading-relaxed text-[#7A4A08]/85">
          Zen Stores will never ask you to pay a different account. If someone messages you with
          other bank details, it is not us \u2014 confirm with us on WhatsApp before you send anything.
        </p>
      </div>
    </div>
  );
}
