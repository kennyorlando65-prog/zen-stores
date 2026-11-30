import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Spinner, Notice, Field, Badge } from '../../components/ui';
import { logAction } from './log';

const LANES = [
  { code: 'Air-GZ-Lagos', label: 'Air \u00b7 Guangzhou \u2192 Lagos', ship_type: 'air', origin: 'gz', destination: 'lagos', eta: [14, 21] },
  { code: 'Air-HK-Lagos', label: 'Air \u00b7 Hong Kong \u2192 Lagos', ship_type: 'air', origin: 'hk', destination: 'lagos', eta: [14, 21] },
  { code: 'Air-GZ-Kano', label: 'Air \u00b7 Guangzhou \u2192 Kano', ship_type: 'air', origin: 'gz', destination: 'kano', eta: [14, 21] },
  { code: 'Air-HK-Kano', label: 'Air \u00b7 Hong Kong \u2192 Kano', ship_type: 'air', origin: 'hk', destination: 'kano', eta: [14, 21] },
  { code: 'Sea-Lagos', label: 'Sea \u00b7 Lagos', ship_type: 'sea', origin: 'gz', destination: 'lagos', eta: [60, 90] },
  { code: 'Sea-Kano', label: 'Sea \u00b7 Kano', ship_type: 'sea', origin: 'gz', destination: 'kano', eta: [60, 90] },
  { code: 'Sea-CBM-Lagos', label: 'Sea by CBM \u00b7 Lagos', ship_type: 'sea_cbm', origin: 'gz', destination: 'lagos', eta: [60, 90] },
  { code: 'Sea-CBM-Kano', label: 'Sea by CBM \u00b7 Kano', ship_type: 'sea_cbm', origin: 'gz', destination: 'kano', eta: [60, 90] },
];

export default function Cycles() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [ok, setOk] = useState(false);

  const load = async () => {
    setLoading(true);
    const { data, error: e } = await supabase.from('shipment_cycles').select('*').order('code');
    if (e) setError(e.message);
    setRows(data || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const update = async (row, patch) => {
    setBusy(true);
    setError(null);
    try {
      const { error: e } = await supabase.from('shipment_cycles').update(patch).eq('id', row.id);
      if (e) throw e;
      await logAction('Updated shipment cycle', 'shipment_cycle', row.id, { code: row.code, ...patch });
      await load();
      setOk(true);
      setTimeout(() => setOk(false), 2000);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const createMissing = async () => {
    setBusy(true);
    try {
      const existing = new Set(rows.map((r) => r.code));
      const missing = LANES.filter((l) => !existing.has(l.code));
      if (missing.length) {
        await supabase.from('shipment_cycles').insert(
          missing.map((l) => ({
            code: l.code,
            label: l.label,
            ship_type: l.ship_type,
            origin: l.origin,
            destination: l.destination,
            cutoff_date: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
            eta_days_min: l.eta[0],
            eta_days_max: l.eta[1],
          }))
        );
        await logAction('Created missing shipment cycles', 'shipment_cycle', null, {
          codes: missing.map((m) => m.code),
        });
      }
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="grid place-items-center py-16">
        <Spinner className="h-6 w-6 text-muted" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[13px] font-semibold">Shipment cycles</p>
          <p className="mt-1 max-w-xl text-[12px] leading-relaxed text-muted">
            A cycle is defined by type, route and destination. Lanes are never mixed \u2014 an order
            with items from two airports ships in two batches. The cut-off date is what customers
            see on the product page.
          </p>
        </div>
        <button type="button" onClick={createMissing} disabled={busy} className="btn-ghost btn-sm">
          Create missing lanes
        </button>
      </div>

      {error && <div className="mb-3"><Notice tone="bad">{error}</Notice></div>}
      {ok && <div className="mb-3"><Notice tone="ok">Cycle updated.</Notice></div>}

      <div className="space-y-2.5">
        {rows.map((c) => (
          <div key={c.id} className="card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[13.5px] font-medium">{c.label}</p>
                <p className="mt-0.5 font-mono text-[11px] text-muted">{c.code}</p>
              </div>
              <Badge tone={c.is_active ? 'ok' : 'neutral'}>
                {c.is_active ? 'Active' : 'Paused'}
              </Badge>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-4">
              <Field label="Cut-off date" htmlFor={`cut-${c.id}`}>
                <input
                  id={`cut-${c.id}`}
                  type="date"
                  defaultValue={c.cutoff_date}
                  onBlur={(e) => {
                    if (e.target.value && e.target.value !== c.cutoff_date) {
                      update(c, { cutoff_date: e.target.value });
                    }
                  }}
                  className="field"
                />
              </Field>
              <Field label="Transit min (days)" htmlFor={`min-${c.id}`}>
                <input
                  id={`min-${c.id}`}
                  type="number"
                  min="1"
                  defaultValue={c.eta_days_min}
                  onBlur={(e) => {
                    const v = Number(e.target.value);
                    if (v && v !== c.eta_days_min) update(c, { eta_days_min: v });
                  }}
                  className="field"
                />
              </Field>
              <Field label="Transit max (days)" htmlFor={`max-${c.id}`}>
                <input
                  id={`max-${c.id}`}
                  type="number"
                  min="1"
                  defaultValue={c.eta_days_max}
                  onBlur={(e) => {
                    const v = Number(e.target.value);
                    if (v && v !== c.eta_days_max) update(c, { eta_days_max: v });
                  }}
                  className="field"
                />
              </Field>
              <div className="flex items-end pb-2.5">
                <label className="flex items-center gap-2 text-[12.5px]">
                  <input
                    type="checkbox"
                    checked={c.is_active}
                    onChange={(e) => update(c, { is_active: e.target.checked })}
                    className="h-4 w-4 rounded border-line"
                  />
                  Accepting orders
                </label>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
