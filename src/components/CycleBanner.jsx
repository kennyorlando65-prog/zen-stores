import { useStore } from '../lib/store-context';
import { naira } from '../lib/pricing';

/**
 * The orange pre-order banner. Shows the next cut-off date for the lane the
 * customer is looking at, so nobody orders into a cycle that has already closed.
 */
export default function CycleBanner({ shipType = 'air', origin = 'gz', destination = 'lagos', compact = false }) {
  const { cycles } = useStore();
  const cycle = cycles.find(
    (c) =>
      c.ship_type === shipType &&
      c.destination === destination &&
      (c.origin || null) === (origin || null)
  );

  if (!cycle) return null;

  const cutoff = new Date(cycle.cutoff_date + 'T23:59:59');
  const days = Math.max(0, Math.ceil((cutoff - Date.now()) / 86400000));
  const dateStr = cutoff.toLocaleDateString('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  if (compact) {
    return (
      <p className="text-[12px] text-muted">
        Next cycle closes <span className="font-semibold text-ink">{dateStr}</span>
        {days > 0 ? ` \u00b7 ${days} day${days === 1 ? '' : 's'} left` : ' \u00b7 closing today'}
      </p>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl2 bg-accent px-4 py-3 text-white sm:px-5">
      <div className="flex items-center gap-2.5">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/20 text-[13px]">
          \u23f1
        </span>
        <p className="text-[13px] font-medium leading-snug">
          Pre-order for the {cycle.label} cycle \u2014 closes{' '}
          <span className="font-semibold">{dateStr}</span>
        </p>
      </div>
      <p className="text-[12px] font-semibold text-white/90">
        {days > 0 ? `${days} day${days === 1 ? '' : 's'} left` : 'Closing today'}
      </p>
    </div>
  );
}

/** Rate strip: shows the per-kg rate for the lane, so the maths is never a mystery. */
export function RateStrip({ rate, unit = 'kg', note }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-xl border border-line bg-sand/60 px-3.5 py-2.5">
      <span className="text-[12px] text-muted">Freight rate</span>
      <span className="tnum text-[13px] font-semibold">
        {naira(rate)} / {unit}
      </span>
      {note && <span className="text-[11.5px] text-muted">\u00b7 {note}</span>}
    </div>
  );
}
