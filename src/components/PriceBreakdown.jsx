import { Link } from 'react-router-dom';
import { naira, kg, laneLabel } from '../lib/pricing';

/**
 * The price breakdown box. Used on the product page, at checkout and on the
 * order page so the customer sees the same four lines everywhere.
 *
 * Copy rule: this box never claims a saving. It states what each line costs.
 */
export default function PriceBreakdown({
  item,
  service,
  shipping,
  courier,
  total,
  weight,
  lane,
  compact = false,
  showTotal = true,
  title = 'Price breakdown',
}) {
  return (
    <div className={`rounded-xl2 border border-line bg-white ${compact ? 'p-4' : 'p-5'}`}>
      {title && (
        <div className="mb-3 flex items-baseline justify-between">
          <p className="text-[13px] font-semibold">{title}</p>
          {lane && <p className="text-[11px] text-muted">{lane}</p>}
        </div>
      )}

      <div className="divide-y divide-line/70">
        <div className="prow">
          <span className="text-ink2">Item</span>
          <span className="tnum whitespace-nowrap">{naira(item)}</span>
        </div>
        <div className="prow">
          <span className="text-ink2">Service fee</span>
          <span className="tnum whitespace-nowrap">{naira(service)}</span>
        </div>
        <div className="prow">
          <span className="text-ink2">
            Shipping
            {weight != null && (
              <span className="ml-1.5 text-[12px] text-muted">{kg(weight)}</span>
            )}
          </span>
          <span className="tnum whitespace-nowrap">{naira(shipping)}</span>
        </div>
        <div className="prow">
          <span className="text-ink2">Local courier</span>
          <span className="tnum whitespace-nowrap">{naira(courier)}</span>
        </div>
      </div>

      {showTotal && (
        <div className="prow-total mt-1">
          <span>Total to pay</span>
          <span className="tnum whitespace-nowrap text-[18px]">{naira(total)}</span>
        </div>
      )}
    </div>
  );
}

/** The four-line breakdown as a single sentence, for tight spaces. */
export function BreakdownLine({ item, service, shipping, courier, total }) {
  return (
    <p className="text-[12.5px] leading-relaxed text-muted">
      {naira(item)} item + {naira(service)} service fee + {naira(shipping)} shipping +{' '}
      {naira(courier)} courier = <span className="font-semibold text-ink">{naira(total)}</span>
    </p>
  );
}

/** Small inline "what you pay" strip used on product cards. */
export function PriceTag({ price, weight, shipType, origin, destination }) {
  return (
    <div>
      <p className="tnum text-[15px] font-semibold">{naira(price)}</p>
      <p className="mt-0.5 text-[11.5px] text-muted">
        {kg(weight)} \u00b7 {laneLabel(shipType, origin, destination)}
      </p>
    </div>
  );
}

export function HowItWorksLink() {
  return (
    <Link to="/how-it-works" className="text-[12.5px] font-medium text-accent-dark hover:underline">
      How the price is built \u2192
    </Link>
  );
}
