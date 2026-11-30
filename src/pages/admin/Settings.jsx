import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useStore } from '../../lib/store-context';
import { naira, ratePerCbm } from '../../lib/pricing';
import { Spinner, Notice, Field } from '../../components/ui';
import { logAction } from './log';

/**
 * Every rate on the site is typed here. Nothing is hard-coded, because the
 * shipping agent has not confirmed the final rules yet.
 */
export default function Settings({ onSaved }) {
  const { settings, reload } = useStore();
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [ok, setOk] = useState(false);

  useEffect(() => {
    if (settings) setForm({ ...settings });
  }, [settings]);

  if (!form) {
    return (
      <div className="grid place-items-center py-16">
        <Spinner className="h-6 w-6 text-muted" />
      </div>
    );
  }

  const set = (k) => (e) =>
    setForm((f) => ({
      ...f,
      [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.value,
    }));

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setOk(false);
    try {
      const { id, updated_at, ...patch } = form;
      const { error: err } = await supabase.from('store_settings').update(patch).eq('id', 1);
      if (err) throw err;
      await logAction('Updated store settings', 'store_settings', 1, {
        store_open: patch.store_open,
        payment_provider: patch.payment_provider,
      });
      await reload();
      onSaved?.();
      setOk(true);
      setTimeout(() => setOk(false), 2500);
    } catch (err) {
      setError(err.message || 'Could not save the settings.');
    } finally {
      setBusy(false);
    }
  };

  const num = (label, key, hint) => (
    <Field label={label} htmlFor={key} hint={hint}>
      <input id={key} type="number" min="0" step="any" value={form[key] ?? 0} onChange={set(key)} className="field" />
    </Field>
  );

  return (
    <form onSubmit={save} className="space-y-4">
      {error && <Notice tone="bad">{error}</Notice>}
      {ok && <Notice tone="ok">Settings saved. The storefront is using the new rates.</Notice>}

      {/* storefront */}
      <section className="card p-5">
        <p className="mb-1 text-[13px] font-semibold">Storefront</p>
        <p className="mb-4 text-[12px] text-muted">
          While the store is closed, customers can browse but cannot place an order.
        </p>
        <label className="flex items-center gap-2.5 text-[13px]">
          <input
            type="checkbox"
            checked={Boolean(form.store_open)}
            onChange={(e) => setForm((f) => ({ ...f, store_open: e.target.checked }))}
            className="h-4 w-4 rounded border-line"
          />
          Store is open for orders
        </label>
        <div className="mt-3">
          <Field label="Message shown while closed" htmlFor="closed">
            <textarea id="closed" rows={2} value={form.store_closed_message || ''} onChange={set('store_closed_message')} className="field" />
          </Field>
        </div>
      </section>

      {/* air */}
      <section className="card p-5">
        <p className="mb-1 text-[13px] font-semibold">Air freight \u2014 per kilogram</p>
        <p className="mb-4 text-[12px] text-muted">Charged on actual weight. No rounding up.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {num('Guangzhou \u2192 Lagos', 'air_gz_lagos')}
          {num('Hong Kong \u2192 Lagos', 'air_hk_lagos')}
          {num('Guangzhou \u2192 Kano', 'air_gz_kano')}
          {num('Hong Kong \u2192 Kano', 'air_hk_kano')}
        </div>
      </section>

      {/* sea */}
      <section className="card p-5">
        <p className="mb-1 text-[13px] font-semibold">Sea freight \u2014 per kilogram</p>
        <p className="mb-4 text-[12px] text-muted">Only offered on products marked sea-eligible.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {num('Sea \u2192 Lagos', 'sea_lagos')}
          {num('Sea \u2192 Kano', 'sea_kano')}
          {num('Minimum kg per shipment', 'sea_min_kg')}
        </div>
      </section>

      {/* cbm */}
      <section className="card p-5">
        <p className="mb-1 text-[13px] font-semibold">Sea by volume \u2014 per CBM</p>
        <p className="mb-4 text-[12px] text-muted">
          Lagos total is {naira(ratePerCbm(form, 'lagos'))} per CBM, Kano total is{' '}
          {naira(ratePerCbm(form, 'kano'))} per CBM.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {num('Lagos \u2014 freight per CBM', 'cbm_lagos_rate')}
          {num('Lagos \u2014 clearance per CBM', 'cbm_lagos_clearance')}
          {num('Lagos \u2014 additional per CBM', 'cbm_lagos_extra')}
          {num('Kano \u2014 freight per CBM', 'cbm_kano_rate')}
          {num('Kano \u2014 clearance per CBM', 'cbm_kano_clearance')}
        </div>
      </section>

      {/* courier */}
      <section className="card p-5">
        <p className="mb-1 text-[13px] font-semibold">Local courier \u2014 per order</p>
        <p className="mb-4 text-[12px] text-muted">Charged once per order, never per batch.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {num('Lagos Mainland', 'courier_lagos_mainland')}
          {num('Lagos Island / Lekki', 'courier_lagos_island')}
          {num('Kano', 'courier_kano')}
        </div>
      </section>

      {/* commercial */}
      <section className="card p-5">
        <p className="mb-1 text-[13px] font-semibold">Commercial</p>
        <p className="mb-4 text-[12px] text-muted">
          The service fee is a percentage of the cost price. It can be overridden per product at
          approval.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          {num('Default service fee %', 'default_service_fee_pct')}
          {num('Referral commission cap (\u20a6)', 'referral_commission_cap')}
          {num('Referral window (days)', 'referral_window_days')}
        </div>
      </section>

      {/* payments */}
      <section className="card p-5">
        <p className="mb-1 text-[13px] font-semibold">Payments</p>
        <p className="mb-4 text-[12px] text-muted">
          Manual is the live flow. Paystack and Flutterwave are wired into the same checkout and
          switch on as soon as their keys are set.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Provider" htmlFor="provider">
            <select id="provider" value={form.payment_provider} onChange={set('payment_provider')} className="field">
              <option value="manual">Manual transfer (OPay)</option>
              <option value="paystack">Paystack</option>
              <option value="flutterwave">Flutterwave</option>
            </select>
          </Field>
          {num('Payment window (hours)', 'payment_window_hours')}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field label="Bank" htmlFor="bank">
            <input id="bank" value={form.opay_bank || ''} onChange={set('opay_bank')} className="field" />
          </Field>
          <Field label="Account name" htmlFor="acct-name">
            <input id="acct-name" value={form.opay_account_name || ''} onChange={set('opay_account_name')} className="field" />
          </Field>
          <Field label="Account number" htmlFor="acct-no">
            <input id="acct-no" value={form.opay_account_number || ''} onChange={set('opay_account_number')} className="field" />
          </Field>
        </div>
        <div className="mt-3 sm:w-1/2">
          <Field label="WhatsApp number" htmlFor="wa" hint="International format, no plus sign.">
            <input id="wa" value={form.whatsapp_number || ''} onChange={set('whatsapp_number')} className="field" />
          </Field>
        </div>
      </section>

      <div className="sticky bottom-4 flex justify-end">
        <button type="submit" disabled={busy} className="btn-primary shadow-lift">
          {busy ? <><Spinner /> Saving\u2026</> : 'Save all settings'}
        </button>
      </div>
    </form>
  );
}
