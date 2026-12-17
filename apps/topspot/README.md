# TopSpot — The Transparent Pay-to-Rank Live Leaderboard

A high-performance, real-time pay-to-rank public leaderboard application modeled after the dynamic economics of `outbound.lol`. Anyone can pay to list a website, and position is governed purely by verified total dollars paid (highest total = #1 Champion).

---

## Architecture Diagram

```mermaid
flowchart TD
    subgraph Client["Client (Next.js 15 App Router)"]
        UI["Leaderboard UI (Tailwind CSS)"]
        ClaimModal["Claim / Top-Up Modal"]
        SSEListener["SSE Stream Listener"]
        LiveTicker["Live Activity Ticker"]
    end

    subgraph Server["Server Core (Node.js / Edge)"]
        RankSQL["Dynamic SQL Ranking (row_number())"]
        SSRFGuard["SSRF & DNS Guard (5s timeout)"]
        Turnstile["Cloudflare Turnstile Verification"]
        ClickTracker["/out/[listingId] Click Redirector"]
        WebhookHandler["/api/webhooks/[provider]"]
        EventBus["Real-Time SSE Event Bus"]
    end

    subgraph DB["Database Engine"]
        Postgres[("PostgreSQL / Drizzle ORM")]
        Locks["Advisory Lock & SELECT FOR UPDATE"]
    end

    UI --> LiveTicker
    UI --> SSEListener
    ClaimModal --> Turnstile --> SSRFGuard --> WebhookHandler
    WebhookHandler --> Locks --> Postgres
    Postgres --> RankSQL --> UI
    WebhookHandler -- "broadcast" --> EventBus --> SSEListener
    UI -- "Visit" --> ClickTracker --> Postgres
```

---

## Key Features

1. **Pure Proof-of-Stake Ranking**: Rank is calculated dynamically in SQL via `ROW_NUMBER() OVER (ORDER BY total_paid_cents DESC, first_paid_at ASC)`. Rank is never stored in tables.
2. **Deterministic Tie-Breaking**: Equal totals never displace an incumbent. Earlier payments keep higher ranks.
3. **Interactive Top-Up Flow**: Entering an existing URL enables Top-Up mode, charging only the difference required to climb.
4. **Instant Live Updates**: Server-Sent Events (SSE) push rank shifts, #1 seizures, and presence counts in real-time.
5. **SSRF & Anti-Bot Defense**: Domain DNS resolution rejects private IP ranges (`127.0.0.0/8`, `169.254.0.0/16`, `10.0.0.0/8`), paired with Cloudflare Turnstile bot verification.
6. **Concurrent & Idempotent Webhooks**: Strict PostgreSQL row-level locks and unique event IDs guarantee that 50 simultaneous payments on one URL produce the exact mathematical sum with zero lost updates.
7. **Sponsored Click Tracker**: Outbound links redirect via `/out/[id]` with `rel="sponsored noopener noreferrer"`, deduplicating repeat clicks within 1 hour using daily-salt IP hashing.

---

## Quickstart

### Prerequisites
- Node.js >= 18.17.0
- pnpm >= 9.0.0

### Installation

```bash
# 1. Clone repository and navigate to TopSpot
git clone https://github.com/Vinayrajak/ai-automation-suite.git
cd ai-automation-suite/apps/topspot
pnpm install

# 2. Copy environment variables
cp .env.example .env.local

# 3. Run database migrations & seed categories
pnpm db:migrate
pnpm db:seed

# 4. Start local development server
pnpm dev -p 3001
```

Visit [http://localhost:3001](http://localhost:3001) in your browser.

---

## Testing

```bash
# Run all unit and integration tests (33 tests)
pnpm test

# Run 50-simultaneous-payments concurrency test
pnpm test:concurrency
```

---

## Secret Rotation Guide

1. **Stripe Secret Key**: Generate a new restricted key in the Stripe Dashboard, update `STRIPE_SECRET_KEY` in Vercel, and revoke the old key.
2. **Stripe Webhook Secret**: Add a new webhook endpoint in the Stripe Dashboard, update `STRIPE_WEBHOOK_SECRET`, test with a sample event, and delete the legacy endpoint.
3. **Turnstile Secret**: Rotate keys in the Cloudflare Turnstile dashboard, update `TURNSTILE_SECRET_KEY`, and verify human verification continues to pass.
4. **Click Hash Salt**: Change `CLICK_HASH_SALT` at any time to invalidate old IP hash states.
