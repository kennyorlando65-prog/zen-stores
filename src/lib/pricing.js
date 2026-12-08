/**
 * Money + pricing helpers.
 *
 * IMPORTANT: the browser never decides a price. Every naira the customer pays is
 * computed by the `place_order` Postgres function. These helpers exist so the UI
 * can *preview* the same arithmetic the server will do, using the rates the admin
 * has saved in store_settings. If they ever disagree, the server wins.
 */

export const naira = (n) =>
  '₦' + Number(n || 0).toLocaleString('en-NG', { maximumFractionDigits: 0 });

export const nairaExact = (n) =>
  '₦' +
  Number(n || 0).toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export const kg = (n) => `${Number(n || 0).toFixed(2).replace(/\.00$/, '')} kg`;

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/** Rate per kg for a lane, from the admin's saved settings. */
export function ratePerKg(settings, shipType, origin, destination) {
  if (!settings) return 0;
  if (shipType === 'air') {
    if (destination === 'kano') return origin === 'hk' ? settings.air_hk_kano : settings.air_gz_kano;
    return origin === 'hk' ? settings.air_hk_lagos : settings.air_gz_lagos;
  }
  if (shipType === 'sea') return destination === 'kano' ? settings.sea_kano : settings.sea_lagos;
  return 0;
}

/** Naira per CBM for a destination (rate + clearance). */
export function ratePerCbm(settings, destination) {
  if (!settings) return 0;
  if (destination === 'kano') return settings.cbm_kano_rate + settings.cbm_kano_clearance;
  return settings.cbm_lagos_rate + settings.cbm_lagos_clearance + settings.cbm_lagos_extra;
}

export function courierRate(settings, area) {
  if (!settings) return 0;
  if (area === 'lagos_mainland') return settings.courier_lagos_mainland;
  if (area === 'lagos_island') return settings.courier_lagos_island;
  if (area === 'kano') return settings.courier_kano;
  return 0;
}

export const COURIER_AREAS = [
  { value: 'lagos_mainland', label: 'Lagos Mainland', hint: 'Ikeja, Yaba, Surulere, Gbagada' },
  { value: 'lagos_island', label: 'Lagos Island / Lekki', hint: 'VI, Ikoyi, Lekki, Ajah' },
  { value: 'kano', label: 'Kano', hint: 'Kano city' },
];

/** Freight for one line item. CBM products are charged by volume, everything else by weight. */
export function lineShipping(settings, product, qty = 1) {
  if (!settings || !product) return 0;
  if (product.ship_type === 'sea_cbm') {
    return round2(Number(product.cbm || 0) * ratePerCbm(settings, product.destination) * qty);
  }
  return round2(
    Number(product.weight_kg || 0) *
      ratePerKg(settings, product.ship_type, product.origin, product.destination) *
      qty
  );
}

/** Service fee for one line item: a percentage of the cost price, per unit. */
export function lineServiceFee(product, qty = 1) {
  if (!product) return 0;
  return round2((Number(product.cost_price || 0) * Number(product.service_fee_pct || 0)) / 100) * qty;
}

/**
 * Full breakdown for a cart. Mirrors place_order().
 * Returns { lines, itemsTotal, serviceTotal, shippingTotal, courier, total, batches }
 */
export function priceCart(settings, cart, courierArea) {
  const lines = (cart || []).map((entry) => {
    const p = entry.product;
    const qty = entry.qty || 1;
    const item = round2(Number(p.item_price || 0) * qty);
    const service = lineServiceFee(p, qty);
    const shipping = lineShipping(settings, p, qty);
    return {
      ...entry,
      item,
      service,
      shipping,
      lineTotal: round2(item + service + shipping),
      lane: `${p.ship_type}|${p.origin || ''}|${p.destination}`,
    };
  });

  const itemsTotal = round2(lines.reduce((s, l) => s + l.item, 0));
  const serviceTotal = round2(lines.reduce((s, l) => s + l.service, 0));
  let shippingTotal = round2(lines.reduce((s, l) => s + l.shipping, 0));

  // Group into batches by lane — never mix lanes.
  const map = new Map();
  for (const l of lines) {
    const key = l.lane;
    const p = l.product;
    const qty = l.qty || 1;
    if (!map.has(key)) {
      map.set(key, {
        key,
        shipType: p.ship_type,
        origin: p.origin,
        destination: p.destination,
        weight: 0,
        cbm: 0,
        cost: 0,
        items: [],
      });
    }
    const b = map.get(key);
    b.weight = round2(b.weight + Number(p.weight_kg || 0) * qty);
    b.cbm = round2(b.cbm + Number(p.cbm || 0) * qty);
    b.cost = round2(b.cost + l.shipping);
    b.items.push(l);
  }

  // Sea has a per-shipment minimum weight; top the batch up to it.
  const minKg = Number(settings?.sea_min_kg || 0);
  for (const b of map.values()) {
    if (b.shipType === 'sea' && minKg > 0 && b.weight < minKg) {
      const topUp = round2(
        (minKg - b.weight) * ratePerKg(settings, 'sea', b.origin, b.destination)
      );
      b.cost = round2(b.cost + topUp);
      b.minimumApplied = true;
      b.billedWeight = minKg;
      shippingTotal = round2(shippingTotal + topUp);
    } else {
      b.billedWeight = b.weight;
    }
  }

  const courier = courierRate(settings, courierArea);
  const total = round2(itemsTotal + serviceTotal + shippingTotal + courier);

  return {
    lines,
    itemsTotal,
    serviceTotal,
    shippingTotal,
    courier,
    total,
    batches: Array.from(map.values()),
  };
}

/** Human label for a lane, e.g. "Air · Guangzhou → Lagos". */
export function laneLabel(shipType, origin, destination) {
  const type =
    shipType === 'air' ? 'Air' : shipType === 'sea' ? 'Sea' : 'Sea by CBM';
  const o = origin === 'hk' ? 'Hong Kong' : origin === 'gz' ? 'Guangzhou' : '';
  const d = destination === 'kano' ? 'Kano' : 'Lagos';
  return o ? `${type} · ${o} → ${d}` : `${type} · ${d}`;
}

export const ORDER_STATUS_LABEL = {
  awaiting_payment: 'Awaiting payment',
  part_payment: 'Part payment',
  paid: 'Payment received',
  purchased: 'Purchased from supplier',
  in_transit: 'In transit',
  arrived: 'Arrived in Nigeria',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
  price_expired: 'Price expired',
};

export const ORDER_TIMELINE = [
  'awaiting_payment',
  'paid',
  'purchased',
  'in_transit',
  'arrived',
  'out_for_delivery',
  'delivered',
];

export function statusTone(status) {
  if (['delivered'].includes(status)) return 'ok';
  if (['cancelled', 'refunded', 'price_expired'].includes(status)) return 'bad';
  if (['awaiting_payment', 'part_payment'].includes(status)) return 'warn';
  return 'neutral';
}

/**
 * The required shipping-rate note. The rate is interpolated from the
 * admin's saved settings, never hard-coded, so it stays true when the
 * rate changes. Shown under the shipping line at checkout.
 */
export function shippingRateNote(settings, rate) {
  const r = Number(rate || 0);
  return (
    `Shipping is calculated at the current rate of ${naira(r)}/kg. ` +
    'Rates are reviewed periodically and may change for future orders — ' +
    'the rate shown at checkout is the rate you pay.'
  );
}

/** The rate a cart's first line would use, for the note above. */
export function cartRate(settings, cart) {
  const first = (cart || []).find((l) => l.product?.ship_type !== 'sea_cbm');
  if (!first || !settings) return 0;
  const p = first.product;
  return ratePerKg(settings, p.ship_type, p.origin, p.destination);
}

/**
 * The sentinel the server reads as "start or join the batch for my
 * route and city". The first customer to send it creates the batch.
 */
export const JOIN_ANY_BATCH = '00000000-0000-0000-0000-000000000000';

/** Round a weight up to the billing step, mirroring public.billed_kg(). */
export function billedKg(weight, step = 1) {
  const w = Number(weight || 0);
  const s = Number(step || 1) || 1;
  if (w <= 0) return 0;
  return Math.ceil(w / s) * s;
}

/** Human label for a consolidation quote, used on the product page. */
export function consolidationLabel(quote) {
  if (!quote || !quote.supported) return null;
  const solo = Number(quote.solo?.cost || 0);
  const cons = Number(quote.consolidated?.cost || 0);
  const saving = Number(quote.consolidated?.saving || 0);
  return {
    solo,
    consolidated: cons,
    saving,
    hasSaving: saving > 0,
    members: Number(quote.batch?.member_count || 0),
    stepKg: Number(quote.step_kg || 1),
  };
}
