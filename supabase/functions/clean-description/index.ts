// Supabase Edge Function: clean-description
//
// Runs server-side with GEMINI_API_KEY in the environment — the key never
// reaches the browser.
//
// Takes the raw text an admin pasted (usually Chinese, copied straight off a
// Pinduoduo listing) and returns clean, customer-facing English plus a
// suggested category. It does NOT write to the database: the admin reviews the
// result in the form, edits it if they want, and saves. Nothing is published
// by this function.
//
// Admin-only. The caller's JWT is verified and their profile role is checked
// against the database — hiding the button in the UI is not the enforcement.
//
// Deploy:  supabase functions deploy clean-description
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
    // ---------- 1. authenticate the caller ----------
    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
      return json({ error: 'Not signed in.' }, 401);
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL'),
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    );

    // Verify the JWT against Supabase Auth, then read the role from the
    // database. Never trust a role sent in the request body.
    const { data: userData, error: userErr } = await supabase.auth.getUser(
      authHeader.replace('Bearer ', '')
    );
    if (userErr || !userData?.user) {
      return json({ error: 'Not signed in.' }, 401);
    }

    const { data: profile, error: profErr } = await supabase
      .from('profiles')
      .select('role, is_active')
      .eq('id', userData.user.id)
      .maybeSingle();

    if (profErr) return json({ error: 'Could not verify your account.' }, 500);
    if (!profile || profile.role !== 'admin' || profile.is_active === false) {
      return json({ error: 'Only an admin can clean a description.' }, 403);
    }

    // ---------- 2. read the input ----------
    const { raw_text, categories } = await req.json();
    const raw = String(raw_text || '').trim();

    if (!raw) return json({ error: 'Paste the raw description first.' }, 400);
    if (raw.length > 6000) {
      return json({ error: 'That description is too long. Trim it to 6000 characters.' }, 400);
    }

    // The form sends the live category names so the model picks from the real
    // list rather than inventing one. Fall back to the seeded eight.
    const catList = Array.isArray(categories) && categories.length
      ? categories.map((c) => String(c).trim()).filter(Boolean)
      : [
          'Home & Kitchen',
          'Audio',
          'Phone Accessories',
          'Smart Home',
          'Fashion',
          'Beauty & Skincare',
          'Bags & Travel',
          'Appliances',
        ];

    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) {
      return json(
        {
          error:
            'GEMINI_API_KEY is not set on the server, so the description could not be cleaned. Set it with: supabase secrets set GEMINI_API_KEY=...',
        },
        503
      );
    }

    // ---------- 3. the prompt ----------
    const prompt = `You are writing product copy for a Nigerian online store that resells goods sourced from Pinduoduo in China.

The text below was copied from a Pinduoduo listing. It is often partly or fully in Chinese, and it is full of marketplace noise: seller slogans, shipping disclaimers, "hot sale", "factory direct", emoji, repeated keywords, and specs jammed together.

YOUR JOB
1. TRANSLATE any Chinese into English. This is required — do not leave Chinese characters in the output, and do not skip a section because it is in Chinese.
2. Rewrite it as clean, natural, customer-facing English that a shopper in Lagos can read and understand.
3. Keep the real facts: what the item is, its material, size, colour options, capacity, and what is in the box. Drop the marketing noise and the seller's own shipping promises.
4. Do not invent specifications that are not in the source text. If a detail is missing, leave it out rather than guessing.
5. Write 2 to 4 short paragraphs, or a short intro plus a few bullet points. Plain sentences. No emoji, no ALL CAPS, no exclamation marks, no "hot sale" style hype.
6. Also give a short, clean English product title (max 70 characters) and pick the single best category.

CATEGORIES — choose exactly one of these, copied character for character:
${catList.map((c) => `- ${c}`).join('\n')}

RAW TEXT
"""
${raw}
"""

Reply with JSON only, no markdown, no code fences:
{"title": "<clean English product title, max 70 chars>", "description": "<the cleaned English description>", "category": "<one category name from the list above, exactly as written>"}`;

    // ---------- 4. call Gemini ----------
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 1200 },
        }),
      }
    );

    if (!res.ok) {
      const detail = await res.text();
      return json(
        {
          error: `Gemini returned ${res.status}. Try again, or write the description by hand.`,
          detail: detail.slice(0, 300),
        },
        502
      );
    }

    const payload = await res.json();
    const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const cleaned = text.replace(/```json|```/g, '').trim();

    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      return json(
        { error: 'Gemini returned an answer that could not be read. Try again.' },
        502
      );
    }

    const description = String(parsed.description || '').trim();
    if (!description) {
      return json({ error: 'Gemini returned an empty description. Try again.' }, 502);
    }

    // Match the suggested category back to the real list, case-insensitively.
    // If it does not match, return null and let the admin pick — never invent.
    const suggested = String(parsed.category || '').trim();
    const matched =
      catList.find((c) => c.toLowerCase() === suggested.toLowerCase()) || null;

    return json({
      ok: true,
      title: String(parsed.title || '').trim() || null,
      description,
      category: matched,
      category_suggested: suggested || null,
    });
  } catch (err) {
    return json({ error: String(err?.message || err) }, 500);
  }
});
