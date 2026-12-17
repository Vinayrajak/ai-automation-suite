# TopSpot — Production Launch Checklist

Follow these steps in order to take TopSpot live on Vercel with real payments and custom domain.

---

## 1. Environment & Secrets Setup
- [ ] Sign up or log into [Vercel](https://vercel.com)
- [ ] Connect your GitHub repository to Vercel
- [ ] In Vercel Project Settings > **Environment Variables**, configure:
  - `NEXT_PUBLIC_APP_URL`: Your production URL (e.g. `https://topspot.live`)
  - `NEXT_PUBLIC_BRAND_NAME`: Your brand name (e.g. `TopSpot`)
  - `NEXT_PUBLIC_DOMAIN`: Your naked domain (e.g. `topspot.live`)
  - `NEXT_PUBLIC_TAGLINE`: Brand tagline
  - `DATABASE_URL`: PostgreSQL pooled connection string from [Neon](https://neon.tech) or [Supabase](https://supabase.com)
  - `PAYMENT_PROVIDER`: `stripe`
  - `STRIPE_SECRET_KEY`: Live secret key (`rk_live_...` or `sk_live_...`)
  - `STRIPE_WEBHOOK_SECRET`: Webhook signing secret (`whsec_...`)
  - `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`: Live publishable key (`pk_live_...`)
  - `NEXT_PUBLIC_TURNSTILE_SITE_KEY`: Production Cloudflare Turnstile site key
  - `TURNSTILE_SECRET_KEY`: Production Cloudflare Turnstile secret key
  - `ADMIN_PASSWORD`: Strong password for the `/admin` portal
  - `CLICK_HASH_SALT`: 32+ character random secret for IP click hashing

---

## 2. Database Migrations
- [ ] Run migrations against your production database:
  ```bash
  pnpm db:migrate
  pnpm db:seed
  ```
- [ ] Verify that the 12 default categories and founder listing exist in your PostgreSQL database.

---

## 3. Stripe Webhook Endpoint Setup
- [ ] In [Stripe Dashboard > Developers > Webhooks](https://dashboard.stripe.com/webhooks):
  - Click **Add endpoint**
  - **Endpoint URL**: `https://your-domain.com/api/webhooks/stripe`
  - **Events to send**: `checkout.session.completed`
  - Copy the **Signing secret** (`whsec_...`) and paste into your Vercel Environment Variables as `STRIPE_WEBHOOK_SECRET`.
  - Redeploy Vercel to load the new webhook secret.

---

## 4. Cloudflare Turnstile Verification
- [ ] In [Cloudflare Dashboard > Turnstile](https://dash.cloudflare.com/?to=/:account/turnstile):
  - Add your production domain (`topspot.live`)
  - Set mode to **Managed**
  - Copy **Site Key** and **Secret Key** to Vercel environment variables.

---

## 5. Domain & DNS
- [ ] In Vercel Project Settings > **Domains**:
  - Add `topspot.live` and `www.topspot.live`
  - Configure your DNS A and CNAME records pointing to Vercel
  - Verify SSL certificate generation is active.

---

## 6. Pre-Launch Verification
- [ ] Perform a real \$5.00 test listing on the production URL.
- [ ] Confirm receipt of Stripe webhook.
- [ ] Confirm instantaneous promotion to the public leaderboard.
- [ ] Test the `/out/[id]` click redirection to ensure target receives traffic with `?ref=topspot.live`.
- [ ] Verify `/admin` route is password protected and allows hiding/blocking.
