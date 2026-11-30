import { Link } from 'react-router-dom';

export function Badge({ tone = 'neutral', children, className = '' }) {
  const tones = {
    neutral: 'bg-sand text-ink2 border-line',
    ok: 'bg-[#EAF5EF] text-ok border-[#CBE7D8]',
    warn: 'bg-[#FDF3E3] text-warn border-[#F3DFBB]',
    bad: 'bg-[#FDECEA] text-bad border-[#F6CFC9]',
    accent: 'bg-accent-soft text-accent-dark border-[#F8D6BE]',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function Spinner({ className = '' }) {
  return (
    <span
      className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`}
      aria-hidden="true"
    />
  );
}

export function Empty({ title, body, action }) {
  return (
    <div className="card flex flex-col items-center gap-3 px-6 py-14 text-center">
      <div className="grid h-11 w-11 place-items-center rounded-full bg-sand text-lg">\u25e6</div>
      <p className="h3">{title}</p>
      {body && <p className="max-w-sm text-sm text-muted">{body}</p>}
      {action}
    </div>
  );
}

export function Notice({ tone = 'neutral', title, children }) {
  const tones = {
    neutral: 'border-line bg-sand text-ink2',
    warn: 'border-[#F3DFBB] bg-[#FDF3E3] text-[#7A4A08]',
    bad: 'border-[#F6CFC9] bg-[#FDECEA] text-[#8A1C12]',
    ok: 'border-[#CBE7D8] bg-[#EAF5EF] text-[#14563A]',
    accent: 'border-[#F8D6BE] bg-accent-soft text-[#8A3D0C]',
  };
  return (
    <div className={`rounded-xl border px-4 py-3 text-sm ${tones[tone]}`}>
      {title && <p className="mb-1 font-semibold">{title}</p>}
      <div className="leading-relaxed">{children}</div>
    </div>
  );
}

export function SectionHead({ eyebrow, title, body, action }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h2 className="h2">{title}</h2>
        {body && <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">{body}</p>}
      </div>
      {action}
    </div>
  );
}

export function PriceRow({ label, value, hint, strong }) {
  return (
    <div className={strong ? 'prow-total' : 'prow'}>
      <span className={strong ? '' : 'text-ink2'}>
        {label}
        {hint && <span className="ml-1.5 text-[12px] text-muted">{hint}</span>}
      </span>
      <span className="tnum whitespace-nowrap">{value}</span>
    </div>
  );
}

export function Field({ label, hint, error, children, htmlFor }) {
  return (
    <div>
      {label && (
        <label className="label" htmlFor={htmlFor}>
          {label}
        </label>
      )}
      {children}
      {hint && !error && <p className="mt-1.5 text-[12px] text-muted">{hint}</p>}
      {error && <p className="mt-1.5 text-[12px] font-medium text-bad">{error}</p>}
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          onClick={() => onChange(t.value)}
          className={`whitespace-nowrap rounded-full px-3.5 py-2 text-[13px] font-medium transition-colors ${
            value === t.value ? 'bg-ink text-white' : 'text-ink2 hover:bg-sand'
          }`}
        >
          {t.label}
          {t.count != null && (
            <span className={`ml-1.5 ${value === t.value ? 'text-white/60' : 'text-muted'}`}>
              {t.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

export function Logo({ className = '' }) {
  return (
    <Link to="/" className={`flex items-center gap-2 ${className}`} aria-label="Zen Stores home">
      <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-ink text-[15px] font-bold text-white">
        Z
      </span>
      <span className="text-[15px] font-semibold tracking-[-0.01em]">Zen Stores</span>
    </Link>
  );
}
