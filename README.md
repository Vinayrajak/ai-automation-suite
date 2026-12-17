# AI Automation Suite

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6.svg)](https://www.typescriptlang.org/)
[![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB.svg)](https://www.python.org/)
[![Next.js](https://img.shields.io/badge/Next.js-15%20%26%2016-black.svg)](https://nextjs.org/)

A unified, production-focused monorepo of full-stack AI applications and workflow automations built by **Vinay Rajak** — spanning multi-agent quantitative equity research, cloud social-media publishing pipelines, multimodal video-to-ad studios, and transactional SaaS systems.

---

## Applications Overview

| App | Domain | Stack | Highlights | Docs |
| --- | --- | --- | --- | --- |
| **[`apps/ai-trading-agent`](apps/ai-trading-agent)** | Indian Equity AI Research & Paper Trading (NSE/BSE) | Python 3.12, FastAPI, SQLAlchemy, `yfinance`, `vectorbt`, React + Vite | 7-agent research orchestrator, INR statutory cost model, deterministic risk clamps, walk-forward backtester | [README](apps/ai-trading-agent/README.md) |
| **[`apps/yashvi-social-sync`](apps/yashvi-social-sync)** | Cloud Instagram Reels → YouTube Shorts Sync | Next.js 16, TypeScript, PostgreSQL, Vercel Schedules, Vitest | AES-256-GCM encrypted OAuth tokens, DB-backed idempotency locks, chunked YouTube resumable uploads | [README](apps/yashvi-social-sync/README.md) |
| **[`apps/topspot`](apps/topspot)** | Transparent Pay-to-Rank Live Leaderboard | Next.js 15, Drizzle ORM, PostgreSQL, Stripe, Turnstile, Vitest | Dynamic SQL `ROW_NUMBER()` ranking, SSE live ticker, row-level locked idempotent webhooks, SSRF DNS guard | [README](apps/topspot/README.md) |
| **[`apps/reelframe-ai`](apps/reelframe-ai)** | Video-to-Image Extraction & Ad Cleanup Studio | React 19, TypeScript, Vite 6, Tailwind v4, Google Gemini Vision | Local-first IndexedDB storage, perceptual scene detection, canvas inpainting, 4:5 (1080×1350) ZIP export | [README](apps/reelframe-ai/README.md) |
| **[`apps/video-studio`](apps/video-studio)** | Local Programmatic Video Production Studio | Remotion, React, TypeScript, Python, FFmpeg, OpenCV, `faster-whisper` | Code-driven motion graphics, NVENC/x264 rendering, scene/palette analysis, procedural audio & ducking | [README](apps/video-studio/README.md) |

---

## Repository Architecture

```text
ai-automation-suite/
├── docs/ci-workflow.yml          # Ready-to-enable GitHub Actions CI workflow
├── apps/
│   ├── ai-trading-agent/         # FastAPI backend + React/Vite trading dashboard
│   ├── reelframe-ai/             # Client-first multimodal video frame studio
│   ├── topspot/                  # Real-time PostgreSQL + Stripe leaderboard app
│   ├── video-studio/             # Remotion + FFmpeg/OpenCV/Whisper video studio
│   └── yashvi-social-sync/       # Automated IG Reels -> YT Shorts cloud pipeline
├── CONTRIBUTING.md
├── LICENSE
├── SECURITY.md
└── README.md
```

---

## Quick Start

Each application is self-contained with its own dependency manifest and `.env.example`:

1. **Clone the repository**
   ```bash
   git clone https://github.com/Vinayrajak/ai-automation-suite.git
   cd ai-automation-suite
   ```
2. **Pick an application** under `apps/` and copy its `.env.example` to `.env` or `.env.local`.
3. **Follow the app-specific README**:
   - [Indian Market AI Trading Agent](apps/ai-trading-agent/README.md)
   - [Yashvi Social Sync](apps/yashvi-social-sync/README.md)
   - [TopSpot Leaderboard](apps/topspot/README.md)
   - [ReelFrame AI](apps/reelframe-ai/README.md)
   - [Autonomous AI Video Studio](apps/video-studio/README.md)

---

## Verified Builds & Automated Tests

| Application | Typecheck / Lint | Automated Tests | Production Build |
| --- | --- | --- | --- |
| `apps/ai-trading-agent` | — | `pytest`: **13 / 13 passed** | `node build.mjs` (frontend bundle) |
| `apps/yashvi-social-sync` | `tsc --noEmit` & `eslint` passed | `vitest`: **14 / 14 passed** | `next build` passed |
| `apps/topspot` | `tsc --noEmit` passed | `vitest`: **33 / 33 passed** (incl. PGlite concurrency) | `next build` passed |
| `apps/reelframe-ai` | `tsc --noEmit` passed | — | `vite build` passed |
| `apps/video-studio` | `tsc --noEmit` & `py_compile` passed | `python -m studio.cli --help` passed | Local Remotion + FFmpeg pipeline |

---

## Engineering & Security Standards

- **Zero Secrets in Git:** All runtime credentials use environment variables with documented `.env.example` templates.
- **Database Concurrency & Idempotency:** Transactional locks (`SELECT FOR UPDATE` / PostgreSQL advisory locks) and `UNIQUE` constraints prevent duplicate webhooks or double-uploads.
- **Automated Verification:** Unit, concurrency integration, type-checking, and production build checks are defined in [docs/ci-workflow.yml](docs/ci-workflow.yml) (ready to copy into `.github/workflows/ci.yml`).
- **Security Policy:** See [SECURITY.md](SECURITY.md) for per-app safeguards and responsible disclosure instructions.

---

## License

Released under the [MIT License](LICENSE).
