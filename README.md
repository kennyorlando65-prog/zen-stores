# Zen Stores

A pre-order storefront for buying products from Pinduoduo (China) and shipping them to Nigeria.

Customers see **one store, one product, one price**. Behind the scenes multiple vendors upload
listings; the main admin approves them and sets the final customer price. There is no vendor
payout system \u2014 money moves on WhatsApp.

- **Frontend:** React 18 + Vite + Tailwind, mobile-first
- **Backend:** Supabase (Postgres, Auth, Row Level Security, Edge Functions)
- **Pricing:** computed server-side in a Postgres function, never in the browser

---

## Where things are

```
app/
  src/
    pages/            storefront, checkout, tracking, auth, vendor, admin
      admin/          approvals, orders, payments, cycles, vendors, settings, data
    components/       header, footer, product card, price breakdown, cycle banner
    lib/              supabase client, pricing engine, cart, auth, receipt PDF
  supabase/
    migrations/       0001 schema \u00b7 0002 seed \u00b7 0003 order lookup \u00b7 0004 RLS fixes
    functions/        duplicate-check (Gemini) \u00b7 send-email (Resend) \u00b7 admin-create-user
```

**Full setup, accounts, pricing rules, admin panel and security notes are in
[`app/README.md`](app/README.md).**

---

## Quick start

```bash
cd app
npm install
cp .env.example .env      # add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm run dev               # http://localhost:5173
```

Database, in order:

```bash
psql "$DATABASE_URL" -f supabase/migrations/0001_init.sql
psql "$DATABASE_URL" -f supabase/migrations/0002_seed.sql
psql "$DATABASE_URL" -f supabase/migrations/0003_order_lookup.sql
psql "$DATABASE_URL" -f supabase/migrations/0004_fix_rls.sql
```

---

## The two rules that shape everything

**1. One product, one price.** Two vendors must never list the same item at two prices. Every
upload lands in an admin approval queue; the admin sets the final customer price. A Gemini check
suggests duplicates but never decides. A database trigger stops a vendor publishing or repricing
their own listing, so the rule holds even if a policy is loosened by mistake.

**2. Every naira is computed on the server.** `place_order()` in Postgres builds the total from
four lines \u2014 item + service fee + shipping + local courier. The browser only previews the same
arithmetic. If the two ever disagree, the server wins.

---

## Quality gate

```bash
cd app
npm run build          # must pass
npm run check:copy     # must print COPY GATE PASSED
```

`check:copy` greps the source for banned saving claims (the site never claims a saving from
sharing freight) and for the required pitch copy.

---

## Known limits

- **Email delivery** needs a Resend key. Until then receipts download as PDF but are not emailed.
- **Paystack / Flutterwave** are wired as a switch, not a live integration. Enabling them needs the
  provider's server-side verification webhook.
- **Gemini** needs a real key at deploy time; without one the duplicate check writes a visible
  "did not run" note instead of silently passing.
- **No vendor payouts.** By design \u2014 money moves on WhatsApp.
