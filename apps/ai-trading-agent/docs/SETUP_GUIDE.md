# Setup & User Guide — Indian Market AI Trading Agent

## 1. Quick Start (Paper Mode — ₹1,000 Starting Capital)

1. Copy `.env.example` to `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Start the backend API (also serves the built dashboard on `http://127.0.0.1:8000`):
   ```powershell
   .\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
   ```
3. (Optional rebuild of frontend bundle):
   ```powershell
   cd frontend
   npm.cmd run build
   ```
   Open `http://127.0.0.1:8000` in your browser.

---

## 2. Optional API Credentials

The entire application works out-of-the-box in **Paper Trading Mode** with zero API keys (using `yfinance` for NSE/BSE EOD/delayed research data + Google News India RSS + deterministic multi-agent analysis).

- **Optional LLM Enrichment** (`GEMINI_API_KEY` in `.env`): Enhances natural-language explanations in English/Hinglish.
- **Future Authorized Indian Market Data & Live Execution** (currently **DISABLED** in Paper Mode):
  - **Zerodha Kite Connect**: Add `ZERODHA_API_KEY`, `ZERODHA_API_SECRET`, `ZERODHA_ACCESS_TOKEN`.
  - **Upstox API v2**: Add `UPSTOX_API_KEY`, `UPSTOX_API_SECRET`, `UPSTOX_ACCESS_TOKEN`.
  - **Angel One SmartAPI**: Add `ANGELONE_API_KEY`, `ANGELONE_CLIENT_ID`, `ANGELONE_PIN`, `ANGELONE_TOTP_SECRET`.
- Note: **Alpaca** does **not** support NSE/BSE execution and is excluded.

---

## 3. Running Automated Tests

```powershell
.\.venv\Scripts\python.exe -m pytest trading\tests\test_trading_system.py -v
```
