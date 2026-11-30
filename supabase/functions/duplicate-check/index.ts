// Supabase Edge Function: duplicate-check
//
// Runs server-side with GEMINI_API_KEY in the environment \u2014 the key never
// reaches the browser. It compares a newly uploaded product against existing
// listings and writes an advisory note onto the product row.
//
// It NEVER approves or rejects anything. The admin always decides.
//
// Deploy:  supabase functions deploy duplicate-check
// Secret:  supabase secrets set GEMINI_API_KEY=...

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const MODEL = 'gemini-2.0-flash';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  try {
    const { product_id } = await req.json();
    if (!product_id) return json({ error: 'product_id is required' }, 400);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL'),
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    );

    const { data: product, error: pErr } = await supabase
      .from('products')
      .select('*')
      .eq('id', product_id)
      .maybeSingle();

    if (pErr || !product) return json({ error: 'Product not found' }, 404);

    const { data: existing } = await supabase
      .from('products')
      .select('id, title, pinduoduo_url, cost_price, images')
      .neq('id', product_id)
      .in('status', ['live', 'pending', 'paused', 'sold_out'])
      .limit(60);

    const apiKey = Deno.env.get('GEMINI_API_KEY');

    // No key yet: leave a clear note so the admin knows the check did not run.
    if (!apiKey) {
      await supabase
        .from('products')
        .update({
          ai_note:
            'Duplicate check did not run \u2014 GEMINI_API_KEY is not set on the server. Review this listing manually.',
        })
        .eq('id', product_id);
      return json({ ok: true, ran: false, reason: 'no_api_key' });
    }

    const catalogue = (existing || [])
      .map((p, i) => `${i + 1}. "${p.title}" \u2014 ${p.pinduoduo_url || 'no link'}`)
      .join('\n');

    const prompt = `You are helping a store avoid duplicate listings. One product must have exactly one listing at one price.

NEW LISTING
Title: ${product.title}
Pinduoduo link: ${product.pinduoduo_url || 'none'}
Cost price: ${product.cost_price}

EXISTING LISTINGS
${catalogue || '(none yet)'}

Decide whether the new listing is the same product as any existing listing. Consider the title wording, the product type, and the Pinduoduo link (the same goods_id means the same product).

Reply with JSON only, no markdown:
{"duplicate": true|false, "of_index": <1-based index or null>, "confidence": "high"|"medium"|"low", "reason": "<one short sentence>", "english_title": "<a clean English product title>", "category": "<one of: Home & Kitchen, Audio, Phone Accessories, Smart Home, Fashion, Beauty & Skincare, Bags & Travel, Appliances>"}`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 400 },
        }),
      }
    );

    if (!res.ok) {
      const detail = await res.text();
      await supabase
        .from('products')
        .update({ ai_note: `Duplicate check failed (${res.status}). Review manually.` })
        .eq('id', product_id);
      return json({ ok: false, error: 'gemini_error', detail: detail.slice(0, 300) }, 200);
    }

    const payload = await res.json();
    const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const cleaned = text.replace(/```json|```/g, '').trim();

    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      await supabase
        .from('products')
        .update({ ai_note: 'Duplicate check returned an unreadable answer. Review manually.' })
        .eq('id', product_id);
      return json({ ok: true, ran: true, parsed: false });
    }

    const match =
      parsed.duplicate && parsed.of_index ? (existing || [])[parsed.of_index - 1] : null;

    const note = parsed.duplicate
      ? `Possible duplicate of "${match?.title || 'an existing listing'}" (${parsed.confidence} confidence). ${parsed.reason || ''}`.trim()
      : `No duplicate found. ${parsed.reason || ''}`.trim();

    await supabase
      .from('products')
      .update({
        ai_note: note,
        ai_duplicate_of: match?.id ?? null,
      })
      .eq('id', product_id);

    return json({
      ok: true,
      ran: true,
      duplicate: Boolean(parsed.duplicate),
      of: match?.id ?? null,
      confidence: parsed.confidence ?? null,
      english_title: parsed.english_title ?? null,
      category: parsed.category ?? null,
    });
  } catch (err) {
    return json({ error: String(err?.message || err) }, 500);
  }
});
