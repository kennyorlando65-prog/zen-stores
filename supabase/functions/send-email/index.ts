// Supabase Edge Function: send-email
//
// Drains the email_log queue and sends each queued message through Resend.
// Until RESEND_API_KEY is set, rows stay 'queued' and the site keeps working \u2014
// receipts still generate and download from the tracking page.
//
// Deploy:  supabase functions deploy send-email
// Secret:  supabase secrets set RESEND_API_KEY=... EMAIL_FROM="Zen Stores <orders@yourdomain>"
// Schedule: run every 5 minutes with pg_cron, or call it from a webhook.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

function wrap(subject, body) {
  return `<!doctype html><html><body style="margin:0;background:#FAF8F4;font-family:Inter,Arial,sans-serif;color:#141414">
  <div style="max-width:560px;margin:0 auto;padding:32px 24px">
    <div style="font-size:15px;font-weight:700;letter-spacing:-0.01em;margin-bottom:24px">Zen Stores</div>
    <div style="background:#fff;border:1px solid #E6E1D9;border-radius:16px;padding:24px">
      <h1 style="font-size:18px;margin:0 0 12px">${subject}</h1>
      <p style="font-size:14px;line-height:1.6;color:#3D3A36;margin:0">${body}</p>
    </div>
    <p style="font-size:12px;color:#7A736B;margin-top:20px;line-height:1.6">
      Zen Stores will never ask you to pay a different account. If anyone sends you other bank
      details, confirm with us on WhatsApp first.
    </p>
  </div></body></html>`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL'),
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  );

  const apiKey = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('EMAIL_FROM') || 'Zen Stores <onboarding@resend.dev>';

  const { data: queued, error } = await supabase
    .from('email_log')
    .select('*')
    .eq('status', 'queued')
    .order('created_at')
    .limit(25);

  if (error) return json({ error: error.message }, 500);
  if (!queued?.length) return json({ ok: true, sent: 0, note: 'nothing queued' });

  if (!apiKey) {
    return json({
      ok: true,
      sent: 0,
      queued: queued.length,
      note: 'RESEND_API_KEY is not set \u2014 messages stay queued. Receipts still download from the order page.',
    });
  }

  let sent = 0;
  const failures = [];

  for (const mail of queued) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [mail.to_email],
          subject: mail.subject,
          html: wrap(mail.subject, mail.body || ''),
        }),
      });

      if (!res.ok) {
        const detail = await res.text();
        await supabase
          .from('email_log')
          .update({ status: 'failed', error: detail.slice(0, 400) })
          .eq('id', mail.id);
        failures.push({ id: mail.id, status: res.status });
        continue;
      }

      await supabase.from('email_log').update({ status: 'sent', error: null }).eq('id', mail.id);
      sent += 1;
    } catch (err) {
      await supabase
        .from('email_log')
        .update({ status: 'failed', error: String(err?.message || err).slice(0, 400) })
        .eq('id', mail.id);
      failures.push({ id: mail.id, error: String(err?.message || err) });
    }
  }

  return json({ ok: true, sent, failed: failures.length, failures });
});
