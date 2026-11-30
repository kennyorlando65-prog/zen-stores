import { naira, kg, laneLabel, ORDER_STATUS_LABEL } from './pricing';

/**
 * Receipt PDF, generated in the browser with no dependency.
 *
 * A tiny PDF writer: one page, Helvetica, text lines positioned by hand. It is
 * deliberately simple \u2014 a receipt is a fixed layout, and pulling in a 300KB PDF
 * library for four columns of text is not worth the bundle.
 *
 * The same function is used by the tracking page and the admin panel.
 */
function esc(s) {
  return String(s ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7E]/g, '?');
}

function buildPdf(lines) {
  const content = lines
    .map((l) => {
      const font = l.bold ? '/F2' : '/F1';
      return `BT ${font} ${l.size || 10} Tf 1 0 0 1 ${l.x} ${l.y} Tm (${esc(l.text)}) Tj ET`;
    })
    .join('\n');

  const objects = [];
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  objects.push(
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>'
  );
  objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');

  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((obj, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((o) => {
    pdf += `${String(o).padStart(10, '0')} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  return new Blob([pdf], { type: 'application/pdf' });
}

export function downloadReceipt(order, items = [], batches = [], settings = null) {
  const L = [];
  let y = 790;
  const left = 56;
  const right = 539;

  const line = (text, opts = {}) => {
    L.push({ text, x: opts.x ?? left, y, size: opts.size ?? 10, bold: opts.bold });
    y -= opts.gap ?? 16;
  };
  const row = (label, value, opts = {}) => {
    L.push({ text: label, x: left, y, size: opts.size ?? 10, bold: opts.bold });
    L.push({ text: value, x: right - 150, y, size: opts.size ?? 10, bold: opts.bold });
    y -= opts.gap ?? 16;
  };
  const rule = () => {
    L.push({ text: '____________________________________________________________', x: left, y, size: 9 });
    y -= 14;
  };

  line('ZEN STORES', { size: 20, bold: true, gap: 8 });
  line('Pre-order receipt', { size: 10, gap: 22 });

  line(`Order ${order.reference}`, { size: 13, bold: true, gap: 6 });
  line(
    new Date(order.created_at).toLocaleString('en-NG', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }),
    { size: 9, gap: 6 }
  );
  line(`Status: ${ORDER_STATUS_LABEL[order.status] || order.status}`, { size: 9, gap: 20 });

  rule();

  line('CUSTOMER', { size: 8, bold: true, gap: 14 });
  line(order.full_name, { size: 10, gap: 13 });
  line(order.email, { size: 9, gap: 13 });
  line(order.phone, { size: 9, gap: 13 });
  line(order.address, { size: 9, gap: 13 });
  line(order.city, { size: 9, gap: 20 });

  rule();

  line('ITEMS', { size: 8, bold: true, gap: 15 });
  items.forEach((it) => {
    const title = it.title.length > 46 ? it.title.slice(0, 45) + '\u2026' : it.title;
    L.push({ text: `${it.qty} x ${title}`, x: left, y, size: 9 });
    L.push({ text: naira(it.line_total), x: right - 90, y, size: 9 });
    y -= 13;
    const meta = `${it.ship_type === 'sea_cbm' ? `${it.cbm} CBM` : kg(it.weight_kg)} \u00b7 ${laneLabel(
      it.ship_type,
      it.origin,
      it.destination
    )}${it.variant ? ` \u00b7 ${it.variant}` : ''}`;
    L.push({ text: meta, x: left + 10, y, size: 8 });
    y -= 16;
  });

  y -= 4;
  rule();

  line('PRICE BREAKDOWN', { size: 8, bold: true, gap: 15 });
  row('Items', naira(order.items_total));
  row('Service fee', naira(order.service_fee_total));
  row('Shipping', naira(order.shipping_total));
  row('Local courier', naira(order.courier_fee));
  y -= 2;
  rule();
  row('TOTAL', naira(order.total), { size: 12, bold: true, gap: 22 });

  if (batches.length > 0) {
    line('SHIPMENTS', { size: 8, bold: true, gap: 14 });
    batches.forEach((b) => {
      L.push({ text: b.label, x: left, y, size: 9 });
      L.push({ text: naira(b.shipping_cost), x: right - 90, y, size: 9 });
      y -= 13;
      const meta = `${
        b.ship_type === 'sea_cbm' ? `${b.total_cbm} CBM` : kg(b.total_weight)
      }${b.cutoff_date ? ` \u00b7 cycle closes ${b.cutoff_date}` : ''}`;
      L.push({ text: meta, x: left + 10, y, size: 8 });
      y -= 16;
    });
    y -= 4;
  }

  rule();
  line('PAYMENT', { size: 8, bold: true, gap: 14 });
  line(
    `${settings?.opay_bank || 'OPay'} \u00b7 ${settings?.opay_account_name || 'Zen Stores'} \u00b7 ${
      settings?.opay_account_number || ''
    }`,
    { size: 9, gap: 13 }
  );
  line(`Reference to quote: ${order.reference}`, { size: 9, gap: 20 });

  line(
    'Shipping is charged on actual weight. No rounding up, no top-up after checkout.',
    { size: 8, gap: 12 }
  );
  line('Zen Stores will never ask you to pay a different account.', { size: 8, gap: 12 });

  const blob = buildPdf(L);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `zen-stores-${order.reference}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
