import { useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Spinner } from './ui';

/**
 * Shared product-photo picker.
 *
 * Extracted from the admin product form so vendors get the identical
 * experience: pick photos from the phone gallery or the computer's file
 * picker, upload them to the `product-images` bucket, and get back public
 * URLs to store in `products.images`.
 *
 * `pathPrefix` scopes the object path. The admin uploads to the bucket root
 * (unchanged); a vendor uploads under their own user id, which is exactly what
 * the storage policy checks:
 *
 *   (storage.foldername(name))[1] = auth.uid()::text
 *
 * so one vendor can never write into another vendor's folder.
 *
 * `removeFromStorage` is false for vendors: dropping a photo from the form
 * only drops it from `products.images`. Deleting the stored object stays
 * admin-only, so a vendor cannot strip the images off a live product.
 */

const BUCKET = 'product-images';
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];

export default function ImageUploader({
  value = [],
  onChange,
  pathPrefix = '',
  disabled = false,
  removeFromStorage = true,
  onError,
  onNotice,
  onBusyChange,
  label = 'Photos',
  hint = 'JPG, PNG or WebP, up to 5 MB each. The first photo is the main one.',
  buttonLabel = 'Choose photos',
}) {
  const fileRef = useRef(null);
  const [uploading, setUploading] = useState(null); // { done, total }

  const setBusy = (v) => {
    setUploading(v);
    onBusyChange?.(!!v);
  };

  const pick = () => fileRef.current?.click();

  const onFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = ''; // let the same file be picked again
    if (!files.length) return;

    const base = value; // the parent is disabled while we upload, so this holds

    onError?.(null);
    onNotice?.(null);

    // Validate the whole batch up front so we never half-upload a selection.
    for (const f of files) {
      if (!ALLOWED.includes(f.type)) {
        onError?.(`"${f.name}" is not a JPG, PNG or WebP image.`);
        return;
      }
      if (f.size > MAX_BYTES) {
        onError?.(`"${f.name}" is ${(f.size / 1024 / 1024).toFixed(1)} MB. The limit is 5 MB.`);
        return;
      }
    }

    const added = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      setBusy({ done: i, total: files.length });
      try {
        const ext = (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
        const leaf = `${crypto.randomUUID()}.${ext}`;
        const path = pathPrefix ? `${pathPrefix}/${leaf}` : leaf;

        const { error: upErr } = await supabase.storage
          .from(BUCKET)
          .upload(path, f, { contentType: f.type, upsert: false });

        if (upErr) throw upErr;

        const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(path);
        added.push({ url: pub.publicUrl, path });
      } catch (err) {
        setBusy(null);
        onError?.(
          `Could not upload "${f.name}": ${err.message || 'unknown error'}. ` +
            (added.length ? `${added.length} image(s) did upload and were kept.` : '')
        );
        if (added.length) onChange([...base, ...added]);
        return;
      }
    }

    setBusy(null);
    onChange([...base, ...added]);
    onNotice?.(`${added.length} image${added.length === 1 ? '' : 's'} uploaded.`);
  };

  const remove = async (img) => {
    // Identity is the storage path when we have one, otherwise the URL.
    // Existing images loaded for an edit have no path, so filtering on
    // path alone would match every one of them and delete them all.
    const same = (i) =>
      img.path ? i.path === img.path : i.url === img.url;
    onChange(value.filter((i) => !same(i)));
    if (!removeFromStorage || !img.path) return; // nothing stored to delete
    // Best-effort cleanup; a failure here must not block the user.
    try {
      await supabase.storage.from(BUCKET).remove([img.path]);
    } catch {
      /* orphaned object, harmless */
    }
  };

  return (
    <div>
      <p className="label">{label}</p>
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        onChange={onFiles}
        className="hidden"
      />
      <button
        type="button"
        onClick={pick}
        disabled={disabled || !!uploading}
        className="btn-ghost btn-sm"
      >
        {uploading ? (
          <>
            <Spinner /> Uploading {uploading.done + 1} of {uploading.total}…
          </>
        ) : (
          buttonLabel
        )}
      </button>
      <p className="mt-1.5 text-[12px] text-muted">{hint}</p>

      {value.length > 0 && (
        <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-5">
          {value.map((img, i) => (
            <div key={img.path || img.url} className="relative">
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
                onClick={() => remove(img)}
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
  );
}
