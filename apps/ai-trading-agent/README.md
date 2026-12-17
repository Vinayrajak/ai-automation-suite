# Indian Market AI Trading Agent

An AI-powered Indian stock market (**NSE / BSE**) research, multi-agent decision, paper trading, and backtesting platform engineered around **INR cash-delivery** rules, Indian statutory charges, and strict non-overridable risk controls.

---

## Architecture Overview

```mermaid
flowchart LR
    Data["Market Data Engine (yfinance + exchange-calendars XBOM)"] --> Agents["7-Agent Research Orchestrator"]
    Agents --> Risk["Deterministic Risk Manager & Statutory Cost Model"]
    Risk --> Paper["Paper Trading Engine & SQLite Audit Ledger"]
    Data --> Backtest["Backtesting Engine (vectorbt + Delivery Event Sim)"]
    Paper --> API["FastAPI REST Backend"]
    Backtest --> API
    Agents --> API
    API --> UI["React + Vite Dashboard"]
```

### Core Capabilities

1. **Indian Market Data & IST Session Engine (`trading/market_data/`)**
   - Supports NSE (`.NS`), BSE (`.BO`), and major Indian indices (`^NSEI`, `^NSEBANK`, `^BSESN`) via `yfinance`.
   - `exchange-calendars` (`XBOM`) + `Asia/Kolkata` session state machine (`LIVE_SESSION`, `PRE_OPEN`, `POST_CLOSE`, `CLOSED_HOLIDAY`) with stale-data detection.
2. **7-Agent Research & Decision System (`trading/ai_agents/`)**
   - Independent specialists for Market Research, Technical Analysis, Fundamental Analysis, News & Sentiment, Quantitative Research, Risk Management (veto authority), and Final Decision (`BUY` / `SELL` / `HOLD` / `WAIT`).
   - Provides both professional quantitative rationale and beginner-friendly explanations with an interactive glossary.
3. **INR Paper Trading & Risk Engine (`trading/paper_trading/`, `trading/risk_management/`, `trading/portfolio/`)**
   - Whole-share INR position sizing starting from ₹1,000 paper capital.
   - Models Indian delivery statutory charges (Brokerage, STT, Exchange fees, SEBI fee, Stamp Duty, GST, DP charge).
   - Non-negative cash enforcement, global kill switch (`GLOBAL_KILL_SWITCH`), and SQLite audit logging.
4. **Intraday, Options & Backtesting (`trading/intraday/`, `trading/options/`, `trading/backtesting/`)**
   - Vectorized research (`vectorbt`) paired with an Indian delivery event-driven backtester featuring walk-forward out-of-sample splits and look-ahead bias prevention.
5. **Broker Adapter Interfaces (`trading/broker_adapters/`)**
   - Pluggable preview/adapter interfaces for Zerodha Kite Connect, Upstox API v2, and Angel One SmartAPI (disabled by default in Paper Mode).

---

## Key API Endpoints (`backend/main.py`)

| Endpoint | Description |
| --- | --- |
| `GET /api/health` | Service health and runtime status |
| `GET /api/market/overview` | Indian indices & market session state |
| `GET /api/scanner` | Multi-stock scanner across the Indian universe |
| `GET /api/research/{symbol}` | 7-agent research synthesis for an NSE/BSE symbol |
| `GET /api/portfolio` | Paper wallet balance, holdings, and P&L |
| `POST /api/paper/order` | Submit a risk-checked paper order |
| `POST /api/backtest` | Run walk-forward delivery backtest |
| `POST /api/settings/kill-switch` | Toggle global emergency trading halt |

---

## Quick Start

### 1. Python Backend

```bash
cd apps/ai-trading-agent
python -m venv .venv
# Windows: .venv\Scripts\activate
# Linux/macOS: source .venv/bin/activate
pip install -e .
cp .env.example .env
uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

### 2. Frontend Dashboard (Optional Rebuild)

```bash
cd apps/ai-trading-agent/frontend
npm install
npm run build
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000) to access the dashboard.

### 3. Run Automated Tests

```bash
cd apps/ai-trading-agent
pytest trading/tests/test_trading_system.py -v
```

---

## Documentation

- [Setup & User Guide](docs/SETUP_GUIDE.md)
- [20-Repository Architecture Audit](REPOSITORY_STATUS.md)
