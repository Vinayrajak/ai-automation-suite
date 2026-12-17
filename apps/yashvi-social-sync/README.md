# Yashvi Social Sync — Instagram Reels to YouTube Shorts Automation

A production-ready, cloud-hosted Next.js + TypeScript + PostgreSQL application that automatically syncs newly uploaded Instagram Reels from Yashvi's Instagram Creator account to her connected YouTube channel as YouTube Shorts — running 24/7 in the cloud even when your laptop is switched off.

---

## Architecture & Free-Tier Compatibility

| Layer | Technology | Free-Tier Notes |
| --- | --- | --- |
| Frontend & Backend | **Next.js 16 (App Router) + TypeScript + Tailwind CSS** | Hosted on **Vercel Hobby** (Fluid Compute: 300s max function duration) |
| Cloud Scheduler | **Vercel Schedules** (`vercel.json` -> `/api/cron/sync`) | Hobby supports **every 15 minutes** (15-min jitter, 5,000 runs/month cap). Legacy `crons` on Hobby is 1x/day only. |
| Alternative Scheduler | **GitHub Actions** (`.github/workflows/scheduled-sync.yml`) | 2,000 free min/month on private repos, unlimited on public repos |
| Database | **PostgreSQL** (Neon or Supabase free tier) | DB-backed idempotency via `UNIQUE` constraints + advisory locks |
| Instagram API | **Instagram API with Instagram Login** (`graph.instagram.com`) | Uses `instagram_business_basic` only (least privilege, no scraping) |
| YouTube API | **YouTube Data API v3** + **Google OAuth 2.0** | Chunked resumable upload preserving original MP4 video quality |
| Security | **AES-256-GCM** encrypted tokens at rest, HMAC HTTP-only session cookies, `CRON_SECRET` bearer protection | Zero secrets exposed to client code or logs |

---

## Important Instagram & Vercel Platform Notes

### 1. Instagram `media_url` Behavior on Reels
This app uses the official **Instagram API with Instagram Login** (`instagram_business_basic`) and **never scrapes Instagram**.
- Meta's Graph API **omits `media_url`** if a Reel uses copyrighted/licensed audio from Instagram's audio library or has download restrictions.
- When `media_url` is omitted, Yashvi Social Sync marks that Reel as `media_unavailable` and displays an actionable explanation in the Dashboard and Historical Migration pages instead of failing silently.
- Reels with original audio (or non-restricted audio) include a downloadable `media_url` and sync automatically.

### 2. YouTube OAuth Scopes
- Upload scope: `https://www.googleapis.com/auth/youtube.upload`
- Channel identity verification scope: `https://www.googleapis.com/auth/youtube.readonly` (required by YouTube Data API v3 `channels.list?mine=true` to verify the connected channel).
- Default daily YouTube upload cap in `videos.insert` quota is ~100/day; Yashvi Social Sync defaults `max_daily_uploads` to `5` and `default_youtube_privacy` to `private`, with `auto_publish_enabled = false` until you turn it ON in Settings.

### 3. Vercel Hobby Scheduling Limits
- **Legacy Vercel Cron Jobs (`crons` key)** on Hobby only allow **once per day**.
- **Vercel Schedules (`schedules` key)** in `vercel.json` supports **every 15 minutes** on Hobby (`*/15 * * * *` with `jitter: 15`, up to 5,000 runs/month across your team — 15-min interval uses ~2,880 runs/month).
- If you prefer GitHub Actions, remove `"schedules"` from `vercel.json`, add `APP_URL` and `CRON_SECRET` as GitHub repository secrets, and uncomment the `schedule` block in `.github/workflows/scheduled-sync.yml`.

---

## Database Schema & Migrations

SQL migration lives at `db/migrations/001_initial_schema.sql` and defines:
1. `connected_accounts` (encrypted OAuth access/refresh tokens, expiry, scopes)
2. `instagram_media` (`ig_media_id` UNIQUE, caption, permalink, `media_url`, status)
3. `youtube_uploads` (`ig_media_id` UNIQUE idempotency lock, `youtube_video_id`, retry tracking)
4. `sync_logs` (cron/manual/migration run logs, counts, duration)
5. `automation_settings` (singleton row with safe defaults)
6. `scheduled_migrations` (user-approved historical Reel queue)

The app automatically runs `001_initial_schema.sql` safely with a Postgres advisory lock on first boot, or you can run it manually:

```bash
npm run db:migrate
```

---

## Local Development

```bash
cp .env.example .env.local
# Fill in DATABASE_URL, secrets, Instagram App ID/Secret, Google Client ID/Secret
npm install
npm run db:migrate
npm run dev
```

Verify type checks, lint, tests, and production build:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

---

## End-to-End Production Setup Checklist

Follow these 10 steps in order to go live in the cloud:

### 1. Meta Developer Setup (Instagram API with Instagram Login)
- [ ] Go to [developers.facebook.com](https://developers.facebook.com/) and create an app (type: **Other** -> **Business**, or **Instagram** product).
- [ ] Add **Instagram** product -> **API setup with Instagram login**.
- [ ] Under **Instagram App ID** & **Instagram App Secret**, copy both credentials.
- [ ] Add OAuth Redirect URI: `https://<your-vercel-domain>/api/oauth/instagram/callback` (and `http://localhost:3000/api/oauth/instagram/callback` for local testing).
- [ ] Add Yashvi's Instagram **Creator** account as an **Instagram Tester** in App Roles (and accept the tester invite in Instagram App -> Settings -> Website permissions -> Apps and websites -> Tester invites) while in Development mode, OR submit `instagram_business_basic` for Meta App Review for Live mode.

### 2. Google Cloud & YouTube Data API v3 Setup
- [ ] Create a project in [Google Cloud Console](https://console.cloud.google.com/).
- [ ] Enable **YouTube Data API v3** under APIs & Services -> Library.
- [ ] Configure **OAuth consent screen** (External). Add Yashvi's Google account email under **Test users** (note: in Testing mode, refresh tokens expire after 7 days; publish the app or verify for long-lived production refresh tokens).
- [ ] Add scopes: `https://www.googleapis.com/auth/youtube.upload` and `https://www.googleapis.com/auth/youtube.readonly`.
- [ ] Create **OAuth 2.0 Client ID** (Web application) with Authorized redirect URI: `https://<your-vercel-domain>/api/oauth/youtube/callback`.
- [ ] Copy `Client ID` and `Client Secret`.

### 3. Free PostgreSQL Database Setup (Neon or Supabase)
- [ ] Create a free project on [Neon](https://neon.tech/) or [Supabase](https://supabase.com/).
- [ ] Copy the pooled PostgreSQL connection string (`DATABASE_URL`).
- [ ] Optionally run `npm run db:migrate` locally pointing at `DATABASE_URL` (the app also auto-migrates on first `/api/health` call).

### 4. Generate Security Secrets & Environment Variables
Generate three 32-byte hex keys:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Prepare all variables from `.env.example`:
- `APP_URL` = `https://<your-vercel-domain>`
- `DATABASE_URL`
- `ENCRYPTION_KEY`
- `SESSION_SECRET`
- `CRON_SECRET`
- `ADMIN_EMAIL` & `ADMIN_PASSWORD` (plaintext or `scrypt:` hash)
- `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, `INSTAGRAM_REDIRECT_URI`
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`

### 5. GitHub Repository Setup
- [ ] Initialize git and push the codebase to a private GitHub repository:
  ```bash
  git init
  git add .
  git commit -m "Initial Yashvi Social Sync release"
  git branch -M main
  git remote add origin https://github.com/<username>/yashvi-social-sync.git
  git push -u origin main
  ```

### 6. Vercel Deployment
- [ ] Import the GitHub repository in [Vercel](https://vercel.com/new).
- [ ] Add all Environment Variables from Step 4 into Vercel Project Settings -> Environment Variables (Production).
- [ ] Deploy and confirm `https://<your-vercel-domain>/api/health` returns `{"status":"ok",...}`.

### 7. Instagram & YouTube OAuth Connection
- [ ] Open `https://<your-vercel-domain>/login` and sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
- [ ] Click **Connect Instagram** and authorize Yashvi's Creator account.
- [ ] Click **Connect YouTube** and select Yashvi's YouTube channel.
- [ ] Click **Test Connections** and confirm both show `connected`.

### 8. Cloud Cron Activation
- [ ] In Vercel Dashboard -> Project -> **Schedules**, verify `yashvi-reel-sync` (`*/15 * * * *`) is **Active** for Production.
- [ ] Test manually with:
  ```bash
  curl -X POST https://<your-vercel-domain>/api/cron/sync \
    -H "Authorization: Bearer <CRON_SECRET>"
  ```
- [ ] *(Optional Alternative)* If you prefer GitHub Actions instead of Vercel Schedules, add `APP_URL` and `CRON_SECRET` in GitHub Repo Secrets and enable the `schedule` trigger in `.github/workflows/scheduled-sync.yml`.

### 9. Test Reel Publishing (Safe Verification)
- [ ] Leave **Default YouTube Privacy** on `private` initially in **Settings**.
- [ ] Enable **Auto Publish** ON in **Settings** and save.
- [ ] Upload a short vertical test Reel (with original audio) to Instagram.
- [ ] Wait up to 15–30 minutes (or click **Run Sync Now**) and verify the Short appears in YouTube Studio as `private` and is recorded in `youtube_uploads`.
- [ ] Click **Run Sync Now** a second time and verify `Duplicate Videos Prevented` increments and no second upload occurs.
- [ ] Once verified, switch **Default YouTube Privacy** to `public` (or `unlisted`) if desired.

### 10. Historical Migration
- [ ] Open **Historical Migration** (`/migration`).
- [ ] Click **Import Historical Reels** and use **Load Next Page** to paginate through older Reels.
- [ ] Select approved Reels, configure publish spacing (e.g., every 24 hours) and privacy, and click **Approve & Queue**.
- [ ] Monitor progress in the **Scheduled Migration Queue** table while your laptop is off!
