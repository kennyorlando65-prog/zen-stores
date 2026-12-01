import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useStore } from '../../lib/store-context';
import { naira, kg, laneLabel, ratePerKg, ratePerCbm } from '../../lib/pricing';
import { Badge, Spinner, Notice, Field } from '../../components/ui';
import { logAction } from './log';

/**
 * Admin product creation.
 *
 * The admin pastes the raw Pinduoduo text (often Chinese), asks Gemini to clean
 * it into customer-facing English, picks photos from their phone or computer,
 * and saves. The product goes live immediately — the admin is the approver, so
 * there is no second queue to sit in.
 *
 * The original pasted text is kept in `description_raw`; the cleaned English
 * goes into `description`, which is what Product.jsx renders.
 */

const BUCKET = 'product-images';
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];

const emptyForm = {
  title: '',
  description_raw: '',
  description: '',
  category_id: '',
  pinduoduo_url: '',
  cost_price: '',
  vendor_profit: '',
  service_fee_pct: '20',
  item_price: '',
  weight_kg: '',
  cbm: '',
  ship_type: 'air',
  origin: 'gz',
  destination: 'lagos',
  quantity: '10',
};

export default function Products({ onChanged }) {
  const { settings, categories } = useStore();
  const [form, setForm] = useState(emptyForm);
  const [images, setImages] = useState([]); // [{ url, path }]
  const [uploading, setUploading] = useState(null); // { done, total, name }
  const [cleaning, setCleaning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [ok, setOk] = useState(null);
  const [recent, setRecent] = useState([]);
  const fileRef = useRef(null);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const loadRecent = async () => {
    const { data } = await supabase
      .from('products')
      .select('id, title, status, images, item_price, created_at')
      .order('created_at', { ascending: false })
      .limit(8);
    setRecent(data || []);
  };

  useEffect(() => {
    loadRecent();
  }, []);

  // ---------- AI: clean the pasted description ----------
  const clean = async () => {
    setError(null);
    setOk(null);
    if (!form.description_raw.trim()) {
      setError('Paste the raw description first.');
      return;
    }
    setCleaning(true);
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('clean-description', {
        body: {
          raw_text: form.description_raw,
          categories: categories.map((c) => c.name),
        },
      });

      if (fnErr) {
        // FunctionsHttpError carries the JSON body on .context
        let msg = fnErr.message || 'The AI could not clean that description.';
        try {
          const body = await fnErr.context?.json?.();
          if (body?.error) msg = body.error;
        } catch {
          /* keep the generic message */
        }
        throw new Error(msg);
      }
      if (data?.error) throw new Error(data.error);

      // Map the suggested category name back to a real id. Never invent one.
      const suggestedName = data?.category;
      const match = suggestedName
        ? categories.find((c) => c.name.toLowerCase() === String(suggestedName).toLowerCase())
        : null;

      setForm((f) => ({
        ...f,
        description: data?.description || f.description,
        title: f.title.trim() ? f.title : data?.title || '',
        category_id: match ? match.id : f.category_id,
      }));

      setOk(
        match
          ? `Cleaned. Category suggested: ${match.name}. Check it, then save.`
          : data?.category_suggested
          ? `Cleaned. The AI suggested "${data.category_suggested}", which is not one of your categories — pick one yourself.`
          : 'Cleaned. Check the text, then save.'
      );
    } catch (err) {
      setError(err.message || 'The AI could not clean that description.');
    } finally {
      setCleaning(false);
    }
  };

  // ---------- images: pick from phone/computer, upload ----------
  const pickFiles = () => fileRef.current?.click();

  const onFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = ''; // let the same file be picked again
    if (!files.length) return;

    setError(null);
    setOk(null);

    // Validate everything up front so we do not half-upload a batch.
    for (const f of files) {
      if (!ALLOWED.includes(f.type)) {
        setError(`"${f.name}" is not a JPG, PNG or WebP image.`);
        return;
      }
      if (f.size > MAX_BYTES) {
        setError(`"${f.name}" is ${(f.size / 1024 / 1024).toFixed(1)} MB. The limit is 5 MB.`);
        return;
      }
    }

    const added = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      setUploading({ done: i, total: files.length, name: f.name });
      try {
        const ext = (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
        const path = `${crypto.randomUUID()}.${ext}`;

        const { error: upErr } = await supabase.storage
          .from(BUCKET)
          .upload(path, f, { contentType: f.type, upsert: false });

        if (upErr) throw upErr;

        const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(path);
        added.push({ url: pub.publicUrl, path });
      } catch (err) {
        setUploading(null);
        setError(
          `Could not upload "${f.name}": ${err.message || 'unknown error'}. ` +
            (added.length ? `${added.length} image(s) did upload and were kept.` : '')
        );
        if (added.length) setImages((prev) => [...prev, ...added]);
        return;
      }
    }

    setUploading(null);
    setImages((prev) => [...prev, ...added]);
    setOk(`${added.length} image${added.length === 1 ? '' : 's'} uploaded.`);
  };

  const removeImage = async (img) => {
    setImages((prev) => prev.filter((i) => i.path !== img.path));
    // Best-effort cleanup; a failure here must not block the admin.
    try {
      await supabase.storage.from(BUCKET).remove([img.path]);
    } catch {
      /* orphaned object, harmless */
    }
  };

  // ---------- save ----------
  const save = async (e) => {
    e.preventDefault();
    setError(null);
    setOk(null);

    if (!form.title.trim()) return setError('Give the product a title.');
    if (!form.description.trim()) return setError('The description is empty. Clean it or write one.');
    if (!images.length) return setError('Add at least one photo.');

    setBusy(true);
    try {
      const payload = {
        vendor_id: null,
        title: form.title.trim(),
        description: form.description.trim(),
        description_raw: form.description_raw.trim() || null,
        category_id: form.category_id || null,
        pinduoduo_url: form.pinduoduo_url.trim() || null,
        cost_price: Number(form.cost_price) || 0,
        vendor_profit: Number(form.vendor_profit) || 0,
        service_fee_pct: Number(form.service_fee_pct) || 0,
        item_price: Number(form.item_price) || 0,
        weight_kg: Number(form.weight_kg) || 0,
        cbm: form.ship_type === 'sea_cbm' ? Number(form.cbm) || 0 : null,
        ship_type: form.ship_type,
        origin: form.ship_type === 'sea_cbm' ? 'gz' : form.origin,
        destination: form.destination,
        quantity: Number(form.quantity) || 0,
        images: images.map((i) => i.url),
        status: 'live',
      };

      const { data, error: insErr } = await supabase
        .from('products')
        .insert(payload)
        .select('id')
        .single();
      if (insErr) throw insErr;

      await logAction('Created product', 'product', data.id, {
        title: payload.title,
        price: payload.item_price,
      });

      setOk('Product is live. Customers can see it now.');
      setForm(emptyForm);
      setImages([]);
      await loadRecent();
      onChanged?.();
    } catch (err) {
      setError(err.message || 'Could not save the product.');
    } finally {
      setBusy(false);
    }
  };

  const rate =
    form.ship_type === 'sea_cbm'
      ? ratePerCbm(settings, form.destination)
      : ratePerKg(settings, form.ship_type, form.origin, form.destination);

  const shipping =
    form.ship_type === 'sea_cbm'
      ? Number(form.cbm || 0) * rate
      : Number(form.weight_kg || 0) * rate;

  const serviceFee = (Number(form.cost_price || 0) * Number(form.service_fee_pct || 0)) / 100;
  const margin = Number(form.item_price || 0) - Number(form.cost_price || 0) - serviceFee;

  return (
    <div className="space-y-6">
      <form onSubmit={save} className="card max-w-3xl space-y-4 p-5">
        <div>
          <p className="text-[13px] font-semibold">Add a product</p>
          <p className="mt-1 text-[12px] leading-relaxed text-muted">
            Paste the raw Pinduoduo text, let the AI clean it into English, add photos, and save.
            It goes live straight away.
          </p>
        </div>

        {error && <Notice tone="bad">{error}</Notice>}
        {ok && <Notice tone="ok">{ok}</Notice>}

        {/* ---- raw text + AI ---- */}
        <Field
          label="Raw description (paste from Pinduoduo)"
          htmlFor="p-raw"
          hint="Chinese is fine. The AI translates and cleans it."
        >
          <textarea
            id="p-raw"
            rows={5}
            value={form.description_raw}
            onChange={set('description_raw')}
            className="field"
            placeholder="Paste the whole listing text here…"
          />
        </Field>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={clean}
            disabled={cleaning || !form.description_raw.trim()}
            className="btn-ghost btn-sm"
          >
            {cleaning ? <><Spinner /> Cleaning…</> : 'Clean with AI'}
          </button>
          <span className="text-[11.5px] text-muted">
            Translates Chinese to English and tidies it up.
          </span>
        </div>

        {/* ---- cleaned output ---- */}
        <Field
          label="Customer-facing description"
          htmlFor="p-desc"
          hint="This is what customers read. Edit it freely."
        >
          <textarea
            id="p-desc"
            rows={6}
            value={form.description}
            onChange={set('description')}
            className="field"
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Product title" htmlFor="p-title">
            <input id="p-title" value={form.title} onChange={set('title')} className="field" />
          </Field>
          <Field label="Category" htmlFor="p-cat">
            <select id="p-cat" value={form.category_id} onChange={set('category_id')} className="field">
              <option value="">None</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Field>
        </div>

        {/* ---- images ---- */}
        <div>
          <p className="label">Photos</p>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            onChange={onFiles}
            className="hidden"
          />
          <button type="button" onClick={pickFiles} disabled={!!uploading} className="btn-ghost btn-sm">
            {uploading ? <><Spinner /> Uploading {uploading.done + 1} of {uploading.total}…</> : 'Choose photos'}
          </button>
          <p className="mt-1.5 text-[12px] text-muted">
            JPG, PNG or WebP, up to 5 MB each. The first photo is the main one.
          </p>

          {images.length > 0 && (
            <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-5">
              {images.map((img, i) => (
                <div key={img.path} className="relative">
                  <img
                    src={img.url}
                    alt=""
                    className="aspect-square w-full rounded-lg border border-line object-cover"
                  />
                  {i === 0 && (
                    <span className="absolute left-1 top-1 rounded bg-ink/80 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-white">
                      Main
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => removeImage(img)}
                    className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-white/90 text-[11px] font-bold text-bad shadow"
                    aria-label="Remove photo"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ---- commercial fields ---- */}
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Cost price (₦)" htmlFor="p-cost">
            <input id="p-cost" type="number" min="0" value={form.cost_price} onChange={set('cost_price')} className="field" />
          </Field>
          <Field label="Vendor profit (₦)" htmlFor="p-profit">
            <input id="p-profit" type="number" min="0" value={form.vendor_profit} onChange={set('vendor_profit')} className="field" />
          </Field>
          <Field label="Service fee %" htmlFor="p-fee">
            <input id="p-fee" type="number" min="0" step="0.5" value={form.service_fee_pct} onChange={set('service_fee_pct')} className="field" />
          </Field>
          <Field label="Customer price (₦)" htmlFor="p-price">
            <input id="p-price" type="number" min="0" value={form.item_price} onChange={set('item_price')} className="field" />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Route" htmlFor="p-type">
            <select id="p-type" value={form.ship_type} onChange={set('ship_type')} className="field">
              <option value="air">Air</option>
              <option value="sea">Sea</option>
              <option value="sea_cbm">Sea by CBM</option>
            </select>
          </Field>
          <Field label="Origin" htmlFor="p-origin">
            <select
              id="p-origin"
              value={form.origin}
              onChange={set('origin')}
              className="field"
              disabled={form.ship_type === 'sea_cbm'}
            >
              <option value="gz">Guangzhou</option>
              <option value="hk">Hong Kong</option>
            </select>
          </Field>
          <Field label="Destination" htmlFor="p-dest">
            <select id="p-dest" value={form.destination} onChange={set('destination')} className="field">
              <option value="lagos">Lagos</option>
              <option value="kano">Kano</option>
            </select>
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Weight (kg)" htmlFor="p-weight">
            <input id="p-weight" type="number" step="0.01" min="0" value={form.weight_kg} onChange={set('weight_kg')} className="field" />
          </Field>
          {form.ship_type === 'sea_cbm' && (
            <Field label="Volume (CBM)" htmlFor="p-cbm">
              <input id="p-cbm" type="number" step="0.01" min="0" value={form.cbm} onChange={set('cbm')} className="field" />
            </Field>
          )}
          <Field label="Quantity" htmlFor="p-qty">
            <input id="p-qty" type="number" min="0" value={form.quantity} onChange={set('quantity')} className="field" />
          </Field>
        </div>

        <Field label="Pinduoduo link (optional)" htmlFor="p-url">
          <input id="p-url" value={form.pinduoduo_url} onChange={set('pinduoduo_url')} className="field" />
        </Field>

        {/* ---- preview ---- */}
        <div className="rounded-xl border border-line bg-white p-3.5">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
            What the customer will see
          </p>
          <div className="grid gap-1.5 text-[12.5px] sm:grid-cols-2">
            <p className="flex justify-between gap-3">
              <span className="text-muted">Item</span>
              <span className="tnum">{naira(form.item_price)}</span>
            </p>
            <p className="flex justify-between gap-3">
              <span className="text-muted">Service fee</span>
              <span className="tnum">{naira(serviceFee)}</span>
            </p>
            <p className="flex justify-between gap-3">
              <span className="text-muted">Shipping</span>
              <span className="tnum">{naira(shipping)}</span>
            </p>
            <p className="flex justify-between gap-3">
              <span className="text-muted">Your margin</span>
              <span className={`tnum ${margin < 0 ? 'text-bad' : ''}`}>{naira(margin)}</span>
            </p>
          </div>
          <p className="mt-2 text-[11.5px] text-muted">
            {laneLabel(form.ship_type, form.origin, form.destination)} ·{' '}
            {form.ship_type === 'sea_cbm' ? `${Number(form.cbm || 0)} CBM` : kg(form.weight_kg)}
          </p>
          {margin < 0 && (
            <p className="mt-2 text-[11.5px] font-medium text-bad">
              This price is below cost plus the service fee. You would lose money on every order.
            </p>
          )}
        </div>

        <button type="submit" disabled={busy || !!uploading} className="btn-primary w-full">
          {busy ? <><Spinner /> Saving…</> : 'Save and publish'}
        </button>
      </form>

      {/* ---- recently added ---- */}
      <div className="card max-w-3xl p-5">
        <p className="mb-3 text-[13px] font-semibold">Recently added</p>
        {recent.length === 0 ? (
          <p className="text-[12.5px] text-muted">Nothing yet.</p>
        ) : (
          <ul className="space-y-2.5">
            {recent.map((p) => (
              <li key={p.id} className="flex items-center gap-3">
                <div className="h-9 w-9 shrink-0 overflow-hidden rounded-md bg-sand">
                  {p.images?.[0] ? (
                    <img src={p.images[0]} alt="" className="h-full w-full object-cover" />
                  ) : null}
                </div>
                <span className="min-w-0 flex-1 truncate text-[12.5px]">{p.title}</span>
                <Badge tone={p.status === 'live' ? 'ok' : 'neutral'}>{p.status}</Badge>
                <span className="tnum shrink-0 text-[12px] text-muted">{naira(p.item_price)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
