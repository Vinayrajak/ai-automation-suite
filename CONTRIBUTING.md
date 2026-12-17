# Contributing

Contributions, bug reports, and improvements are welcome!

## Monorepo Layout

```text
ai-automation-suite/
├── apps/
│   ├── ai-trading-agent/     # Python (FastAPI) + React/Vite Indian equity assistant
│   ├── reelframe-ai/         # React + TypeScript + Vite video-to-image studio
│   ├── topspot/              # Next.js 15 + Drizzle + PostgreSQL leaderboard
│   ├── video-studio/         # Remotion + Python FFmpeg/OpenCV/Whisper video studio
│   └── yashvi-social-sync/   # Next.js 16 + PostgreSQL social sync automation
└── docs/ci-workflow.yml      # Ready-to-enable CI checks across all applications
```

## Development Checklist

1. Copy the target app's `.env.example` to `.env` or `.env.local` (never commit `.env*` files).
2. Run typechecks, unit/integration tests, and production builds for any app you touch before opening a pull request.
3. Ensure no secrets, local database artifacts, or build outputs are staged.
