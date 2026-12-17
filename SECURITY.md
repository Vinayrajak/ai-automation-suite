# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in any application in this repository, please **do not** open a public issue with exploit details. Instead, report it privately via GitHub Security Advisories on this repository.

## Security Design Principles Across Applications

- **No Secrets in Source Control:** All API keys, database URLs, session secrets, and webhook secrets are loaded strictly via environment variables (see each app's `.env.example`).
- **Cryptographic Protections:**
  - `apps/yashvi-social-sync`: AES-256-GCM encrypted OAuth tokens at rest, `scrypt` password hashing, HMAC HTTP-only session cookies, and `CRON_SECRET` bearer verification.
  - `apps/topspot`: Stripe webhook signature verification, PostgreSQL advisory/row-level locks for payment idempotency, SSRF DNS validation rejecting private IP ranges, Cloudflare Turnstile verification, and daily-salted IP click hashing.
  - `apps/ai-trading-agent`: Paper-trading-only default (`LIVE_TRADING_ENABLED=false`), deterministic risk limit clamps, and strict non-negative cash enforcement.
  - `apps/reelframe-ai`: Local-first IndexedDB storage; video assets stay in the browser unless explicitly submitted to configured Gemini endpoints.
  - `apps/video-studio`: 100% local rendering via Remotion, FFmpeg, OpenCV, and `faster-whisper`; raw/reference media directories remain read-only and gitignored.
