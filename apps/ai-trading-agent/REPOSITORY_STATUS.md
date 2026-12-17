# REPOSITORY_STATUS.md — 20-Repository Audit & Integration Plan

Audit conducted on Python 3.12 (`c:\Users\Vinay\Desktop\Automations\Ai Trading Agent\.venv`), Node v22.23.4, Windows 64-bit.
Only repositories whose functionality has actually been installed and verified in `.venv` are marked as **Integrated & Tested**. All others are documented accurately as **Reference / Pattern Adopted**, **Optional External Engine**, or **Not Compatible / Excluded** (never forced into `.venv` when conflicts exist).

---

## Summary Table

| # | Repository | Primary Domain | License | Indian Market Support | Install Status | Integration Status |
|---|---|---|---|---|---|---|
| 1 | `quantopian/zipline` | Event-driven US equity backtester | Apache-2.0 | None natively (US calendars/datasets) | Not installed (Python 2.7/3.5–3.6 legacy) | Excluded (Incompatible with Python 3.12) |
| 2 | `janestreet/agent_skills` | Socratic tutor AI skill (`SKILL.md`) | MIT | Market-agnostic (educational UX) | Cloned (`trading/repositories/agent_skills`) | Pattern Adopted (Beginner Socratic & Glossary Tutor) |
| 3 | `blackrock/advisor-center-agent-skills` | Advisor portfolio review & opportunity card skills | Apache-2.0 | Requires proprietary BlackRock AC360 MCP | Cloned (`trading/repositories/advisor-center-agent-skills`) | Pattern Adopted (Opportunity cards & risk flags UI) |
| 4 | `TauricResearch/TradingAgents` | Multi-agent TypeScript finance research | Apache-2.0 | Partial (via `yahoo-finance2` `.NS`/`.BO`) | Cloned (`trading/repositories/TradingAgents`) | Pattern Adopted (Evidence IDs, Bull/Bear/Risk separation) |
| 5 | `virattt/ai-hedge-fund` | Multi-agent Python hedge fund & risk clamps | MIT | US-centric data API (`financialdatasets.ai`), agnostic core | Cloned (`trading/repositories/ai-hedge-fund`) | Pattern Adopted (Hard deterministic RiskLimits & paper ledger) |
| 6 | `HKUDS/Vibe-Trading` | Natural-language trading agent + FastAPI/React | MIT | Partial (via `yfinance`, `exchange-calendars`) | Inspected via GitHub API | Evaluated (Duplicate FastAPI/React stack; `exchange-calendars` adopted) |
| 7 | `microsoft/RD-Agent` | Automated LLM R&D factor mining | MIT | Requires Qlib data; Linux-targeted | Inspected via GitHub API | Optional Future Research Engine (Linux/Docker/Torch heavy) |
| 8 | `twosigma/flint` | Apache Spark Scala/PySpark time-series RDD | Apache-2.0 | Market-agnostic (Spark 2.3/2.4) | Not installed (Requires JVM/Spark/Scala 2.12) | Excluded (Overkill & incompatible stack) |
| 9 | `openbq-org/OpenBB` (`OpenBB-finance/OpenBB`) | Open Data Platform & MCP server | Apache-2.0 | Partial (via Yahoo Finance provider `.NS`/`.BO`) | Inspected via GitHub API (2.4 GB history) | Optional External Data Platform |
| 10 | `ranaroussi/yfinance` | Yahoo Finance market & fundamentals downloader | Apache-2.0 | Yes — NSE (`.NS`), BSE (`.BO`), `^NSEI`, `^NSEBANK`, `^BSESN` | Cloned & Installed in `.venv` (`yfinance==1.8.0`) | **Integrated & Tested** (Historical & supplementary delayed market data) |
| 11 | `ccxt/ccxt` | Unified crypto exchange API (100+ exchanges) | MIT | None (Crypto & prediction markets only) | Not cloned (9 GB repo; crypto-only) | Excluded (No NSE/BSE equities support) |
| 12 | `shiyu-coder/Kronos` | Candlestick (K-line) foundation model (PyTorch) | MIT | Market-agnostic OHLCV sequences | Cloned (`trading/repositories/Kronos`) | Optional Quantitative Forecasting Add-on (requires `torch>=2.0` + HF weights) |
| 13 | `microsoft/qlib` | AI-oriented quantitative investment platform | MIT | Extensible via custom NSE CSV/bin dumpers | Cloned (`trading/repositories/qlib`) | Optional Quant Research Engine (Cython/MLflow/LightGBM stack isolated) |
| 14 | `polakowo/vectorbt` | Vectorized backtesting & portfolio analytics | Apache-2.0 + Commons Clause | Yes (Pandas/NumPy OHLCV agnostic) | Installed in `.venv` (`vectorbt==1.2.2`) | **Integrated & Tested** (Fast vectorized strategy research + Indian cost adapter) |
| 15 | `nautechsystems/nautilus_trader` | Rust/Python event-driven execution engine | LGPL-3.0 | No native NSE/BSE/Zerodha/Upstox adapter | Inspected via GitHub API | Optional Future Execution Engine |
| 16 | `QuantConnect/Lean` | Institutional C#/.NET + Python backtest/live engine | Apache-2.0 | Has `Market.India` stubs; requires .NET + custom data | Inspected via GitHub API | Optional Heavy Backtest Engine |
| 17 | `freqtrade/freqtrade` | Crypto trading bot (CCXT + Telegram) | GPL-3.0 | None (Crypto-only) | Not installed (Crypto-only + GPL-3.0) | Excluded (No Indian equity support) |
| 18 | `hummingbot/hummingbot` | High-frequency crypto market-making bot | Apache-2.0 | None (Crypto CEX/DEX only) | Not installed (Crypto-only) | Excluded (No Indian equity support) |
| 19 | `alpacahq/alpaca-mcp-server` | Alpaca US stocks/options/crypto MCP server | MIT | None (US Alpaca brokerage only) | Not installed (US markets only) | Excluded (Alpaca does not support NSE/BSE) |
| 20 | `jesse-ai/jesse` | Python crypto trading framework | MIT | None (Crypto-only) | Not installed (Crypto-only) | Excluded (No Indian equity support) |

---

## Detailed Repository Audits

### 1. `quantopian/zipline`
- **Purpose**: Event-driven Python algorithmic trading & backtesting library originally built for Quantopian.
- **Installation status**: Not installed.
- **Compatibility**: Incompatible with Python 3.12 (`README.rst` targets Python 2.7, 3.5, 3.6; relies on legacy Cython/pandas/numpy APIs).
- **Integration status**: Excluded from `.venv` to prevent dependency breakage.
- **Dependencies**: Legacy `numpy`, `pandas`, `Cython`, `bcolz`, US trading calendars.
- **Required API keys**: Quandl (legacy US bundle).
- **Limitations**: Unmaintained upstream; US-equity centric; no native NSE/BSE calendar or Indian statutory delivery cost model. Alternative used: `vectorbt` + custom Indian cash-delivery event backtester + `exchange-calendars` (`XBOM`).

### 2. `janestreet/agent_skills`
- **Purpose**: Curated AI agent skill (`socratic-tutor/SKILL.md`) for interactive mastery-based teaching.
- **Installation status**: Cloned to `trading/repositories/agent_skills`.
- **Compatibility**: Fully compatible (pure Markdown skill specification).
- **Integration status**: Pattern Adopted — informs the beginner-friendly explanation layer and interactive Trading Glossary / Concept Coach in the dashboard.
- **Dependencies**: None.
- **Required API keys**: None (uses host LLM or deterministic explanations).
- **Limitations**: Educational prompt framework only; contains no market data or trading code.

### 3. `blackrock/advisor-center-agent-skills`
- **Purpose**: Structured advisor workflows for portfolio reviews, wealth projections, and flagged vs. clear opportunity cards (`SKILL.md` + rendering specs).
- **Installation status**: Cloned to `trading/repositories/advisor-center-agent-skills`.
- **Compatibility**: Skill specs compatible; runtime tools require BlackRock Advisor Center 360° MCP server.
- **Integration status**: Pattern Adopted — card-grid UX hierarchy (flagged risks first, clear checks second, neutral data-grounded explanations) applied to the Dashboard & Portfolio Risk Scanner.
- **Dependencies**: BlackRock AC360 MCP (proprietary).
- **Required API keys**: BlackRock Advisor Center 360° institutional access.
- **Limitations**: Cannot execute BlackRock MCP tools externally; used strictly for UI/UX presentation patterns.

### 4. `TauricResearch/TradingAgents`
- **Purpose**: TypeScript (`Node >= 22`) multi-agent financial research CLI with evidence citations (`[e7]`), tool registry, and independent specialist agents.
- **Installation status**: Cloned to `trading/repositories/TradingAgents` (Node v22.23.4 present; not npm-installed into runtime to avoid dual Python/TS agent runtimes).
- **Compatibility**: Compatible with Node 22+; uses `yahoo-finance2` and Tauric API / LLM SDKs.
- **Integration status**: Pattern Adopted — `DATA_NOT_INSTRUCTIONS`, strict evidence ID provenance, and independent multi-agent debate/synthesis design implemented in `trading/ai_agents/`.
- **Dependencies**: Node >= 22, `@ai-sdk/*`, `yahoo-finance2`, `zod`, `ink`.
- **Required API keys**: Tauric API key (for proprietary datasets) + LLM provider key (OpenAI/Google/Anthropic/DeepSeek).
- **Limitations**: US-focused data endpoints by default; CLI-only terminal UI.

### 5. `virattt/ai-hedge-fund`
- **Purpose**: Python multi-agent hedge fund framework featuring investor personas, deterministic `RiskLimits` clamping (`hedge_fund/risk/limits.py`), square-root slippage/costs (`hedge_fund/brokers/costs.py`), and hash-chained paper trading ledger.
- **Installation status**: Cloned to `trading/repositories/ai-hedge-fund`.
- **Compatibility**: Requires `python ^3.11`, `langchain-*`, `pydantic`, `pandas`, `numpy`.
- **Integration status**: Pattern Adopted — deterministic non-overridable risk limits ("conviction requests, risk disposes"), paper-broker separation, and explicit cost modeling adapted for Indian INR delivery rules in `trading/risk_management/` and `trading/paper_trading/`.
- **Dependencies**: `langchain-*`, `pydantic`, `pandas`, `scipy`, `textual`.
- **Required API keys**: `FINANCIAL_DATASETS_API_KEY` (US equities) + LLM API key.
- **Limitations**: Data layer (`financialdatasets.ai`) only covers US stocks; allows shorting by default (disabled in our Indian delivery-only engine).

### 6. `HKUDS/Vibe-Trading`
- **Purpose**: FastAPI + React 19 natural-language trading research agent with `yfinance`, `exchange-calendars`, `duckdb`, and `akshare`.
- **Installation status**: Inspected via GitHub API; not cloned/installed into `.venv` to avoid conflicting dependency pins (`pandas<3.0`, `ccxt`, `tushare`, `akshare`).
- **Compatibility**: Python >= 3.11.
- **Integration status**: Evaluated — confirms FastAPI + React + `exchange-calendars` architecture; `exchange-calendars==4.13.4` (`XBOM`) installed and tested directly in `.venv`.
- **Dependencies**: `langchain-core`, `duckdb`, `tushare`, `akshare`, `ccxt`, `yfinance`, `fastapi`.
- **Required API keys**: LLM API key (`OPENAI_API_KEY` / compatible).
- **Limitations**: Heavy China (`tushare`/`akshare`) and crypto (`ccxt`) coupling; not tailored for INR ₹1,000 NSE/BSE delivery constraints.

### 7. `microsoft/RD-Agent`
- **Purpose**: LLM-driven autonomous R&D loop for quantitative factor mining and ML model evolution.
- **Installation status**: Not installed.
- **Compatibility**: Marked `platform-Linux` in README; requires Docker, Selenium, MLflow, PyTorch, `pydantic-ai-slim==1.66.0`.
- **Integration status**: Optional Future Research Engine — keep isolated from core runtime.
- **Dependencies**: `litellm`, `mlflow`, `docker`, `selenium`, `torch`, `pyarrow`, `qlib`.
- **Required API keys**: OpenAI / Azure OpenAI / LiteLLM provider keys.
- **Limitations**: Heavy Linux/Docker orchestration; unsuitable as the primary lightweight Windows personal assistant runtime.

### 8. `twosigma/flint`
- **Purpose**: Scala/Spark `TimeSeriesRDD` library for distributed high-frequency panel data.
- **Installation status**: Not installed.
- **Compatibility**: Requires Apache Spark 2.3/2.4, Scala 2.12, JVM.
- **Integration status**: Excluded.
- **Dependencies**: `spark-core 2.4.3`, `sbt`, Java/Scala toolchain.
- **Required API keys**: None.
- **Limitations**: Distributed cluster dependency for tick-level Spark jobs; unnecessary and incompatible with local Indian retail daily/intraday OHLCV analysis.

### 9. `openbq-org/OpenBB` (`OpenBB-finance/OpenBB`)
- **Purpose**: Unified investment research platform (`openbb` Python SDK + FastAPI + MCP server).
- **Installation status**: Not cloned (2.4 GB git history) or installed into `.venv` to avoid heavy transitive dependency locks (`openbb-cli`, `pywry`, 20+ US data extensions).
- **Compatibility**: Python >= 3.11.5 (`Apache-2.0`).
- **Integration status**: Optional External Data Platform — `yfinance` provides the same Indian equity feed directly without 20+ US/FRED/SEC subpackages.
- **Dependencies**: `openbb-core`, `openbb-platform-api`, `openbb-news`, etc.
- **Required API keys**: Optional per provider (FMP, Polygon, Intrinio, Benzinga).
- **Limitations**: Predominantly US/European data providers; Indian NSE/BSE coverage relies mainly on Yahoo Finance extension (`openbb-yfinance`).

### 10. `ranaroussi/yfinance`
- **Purpose**: Python client for Yahoo Finance historical OHLCV, delayed quotes, fundamentals, corporate actions, and ticker news.
- **Installation status**: Cloned to `trading/repositories/yfinance` and installed in `.venv` (`yfinance==1.8.0`).
- **Compatibility**: Full Python 3.12 compatibility on Windows.
- **Integration status**: **Integrated & Tested** — Verified live retrieval in `.venv` for `^NSEI` (NIFTY 50), `^NSEBANK` (BANK NIFTY), `^BSESN` (SENSEX), `^NSMIDCP`, `RELIANCE.NS`, `TCS.NS`, `ITC.NS`, and `RELIANCE.BO` with IST (`+05:30`) timestamps.
- **Dependencies**: `curl_cffi>=0.17`, `pandas`, `numpy`, `beautifulsoup4`, `lxml`, `peewee`, `pytz`.
- **Required API keys**: None (public endpoints; subject to Yahoo Terms of Use and rate limits).
- **Limitations**: Delayed/research-grade feed (not tick-by-tick exchange-certified execution feed). Used as supplementary/research & fallback data source alongside authorized Indian broker adapter interfaces (Zerodha Kite, Upstox, Angel One).

### 11. `ccxt/ccxt`
- **Purpose**: Unified REST/WebSocket library for 100+ cryptocurrency exchanges and prediction markets.
- **Installation status**: Not cloned (9 GB repo) and not installed.
- **Compatibility**: Python >= 3.10 / Node >= 18.
- **Integration status**: Excluded.
- **Dependencies**: `aiohttp`, `cryptography`, `yarl`.
- **Required API keys**: Crypto exchange keys.
- **Limitations**: Zero support for NSE, BSE, or Indian cash equities.

### 12. `shiyu-coder/Kronos`
- **Purpose**: Decoder-only foundation model pre-trained on candlestick (K-line) OHLCV sequences across 45+ global exchanges.
- **Installation status**: Cloned to `trading/repositories/Kronos` (weights/PyTorch not installed in core `.venv` to keep footprint lean).
- **Compatibility**: Python + PyTorch (`torch>=2.0.0`, `pandas==2.2.2` pinned in its `requirements.txt`).
- **Integration status**: Optional Quant Forecasting Add-on (run in isolated venv if GPU/PyTorch forecasting is enabled later).
- **Dependencies**: `torch>=2.0.0`, `einops==0.8.1`, `huggingface_hub==0.33.1`, `safetensors==0.6.2`.
- **Required API keys**: Optional Hugging Face token.
- **Limitations**: Pins `pandas==2.2.2` (conflicts with `vectorbt` `pandas>=3.0.3`); requires downloading model weights and PyTorch (~2+ GB).

### 13. `microsoft/qlib`
- **Purpose**: Quantitative research platform with Alpha158/Alpha360 factor pipelines, LightGBM/ML models, and backtest evaluation.
- **Installation status**: Cloned to `trading/repositories/qlib`; not pip-installed into `.venv` due to Cython C++ build requirements and `mlflow<3.13` / `redis` / `pymongo` / `numpy<2.0` (for RL) conflicts with `vectorbt` (`numpy>=2.4.6`).
- **Compatibility**: Python 3.8–3.12 (requires C++ compiler for `qlib.data._libs.rolling` / `expanding` Cython extensions).
- **Integration status**: Optional Quant Research Engine — Alpha factor definitions & walk-forward evaluation concepts adopted in `trading/quant_research/` without forcing conflicting Cython/Redis/Mongo dependencies.
- **Dependencies**: `lightgbm`, `cvxpy`, `mlflow<3.13`, `redis`, `pymongo`, `cython`.
- **Required API keys**: None.
- **Limitations**: Built primarily around China A-share & US Yahoo binary datasets; Indian NSE/BSE requires custom data ingestion scripts.

### 14. `polakowo/vectorbt`
- **Purpose**: High-speed Numba/NumPy vectorized backtesting and portfolio performance analytics library.
- **Installation status**: Installed in `.venv` (`vectorbt==1.2.2`).
- **Compatibility**: Python 3.11–3.14; compatible with `pandas==3.1.2` and `numpy==2.5.5` in `.venv`.
- **Integration status**: **Integrated & Tested** — Verified in `.venv` running MA crossover backtest on NSE `ITC.NS` 6-month OHLCV data (`126 rows`). Paired with our Indian statutory cost & whole-share event backtester in `trading/backtesting/`.
- **Dependencies**: `numpy>=2.4.6`, `pandas>=3.0.3`, `numba>=0.66`, `scipy`, `plotly`, `scikit-learn`.
- **Required API keys**: None.
- **Limitations**: **Apache-2.0 with Commons Clause** (permits personal/internal trading research; prohibits commercial resale as a hosted service). Vectorized mode assumes fractional sizing unless coupled with whole-share event simulation — addressed by our hybrid Indian event-driven + vectorbt validator.

### 15. `nautechsystems/nautilus_trader`
- **Purpose**: High-frequency Rust-core + Python event-driven trading engine.
- **Installation status**: Not installed.
- **Compatibility**: LGPL-3.0; Python + Rust/precompiled wheels.
- **Integration status**: Optional Future Execution Engine.
- **Dependencies**: `nautilus_trader` binary wheels / Rust toolchain.
- **Required API keys**: Supported broker/exchange keys (IBKR, Binance, Bybit, Databento, etc.).
- **Limitations**: Over-engineered for daily/swing delivery cash trading with ₹1,000 capital; no out-of-the-box Zerodha/Upstox/Angel One adapter.

### 16. `QuantConnect/Lean`
- **Purpose**: Enterprise C#/.NET + Python algorithmic backtesting & live trading engine.
- **Installation status**: Not installed.
- **Compatibility**: Requires .NET SDK / Docker + Python.NET.
- **Integration status**: Optional Heavy Backtest Engine.
- **Dependencies**: .NET 8/9 runtime, Docker, `lean` CLI.
- **Required API keys**: QuantConnect / Zerodha brokerage module credentials.
- **Limitations**: Requires C#/.NET build pipeline and QuantConnect-formatted zip data bundles for Indian equities (`Market.India`).

### 17. `freqtrade/freqtrade`
- **Purpose**: Open-source Python cryptocurrency trading bot using CCXT and FreqAI.
- **Installation status**: Not installed.
- **Compatibility**: Python >= 3.12; GPL-3.0 license.
- **Integration status**: Excluded.
- **Dependencies**: `ccxt`, `TA-Lib`, `ft-pandas-ta`, `python-telegram-bot`.
- **Required API keys**: Crypto exchange keys.
- **Limitations**: Crypto-only (`ccxt`); no NSE/BSE equity or Indian statutory tax support.

### 18. `hummingbot/hummingbot`
- **Purpose**: High-frequency cryptocurrency market-making and arbitrage bot framework.
- **Installation status**: Not installed.
- **Compatibility**: Requires Cython compilation + `urllib3<2.0` (conflicts with `yfinance`/`requests`).
- **Integration status**: Excluded.
- **Dependencies**: Cython, `web3`, `eth-account`, `solders`, `urllib3<2.0`.
- **Required API keys**: Crypto CEX/DEX keys.
- **Limitations**: Crypto market-making only; incompatible `urllib3` pin; zero Indian stock exchange support.

### 19. `alpacahq/alpaca-mcp-server`
- **Purpose**: Official Model Context Protocol (MCP) server for Alpaca US Brokerage API.
- **Installation status**: Not installed.
- **Compatibility**: Python >= 3.10.
- **Integration status**: Excluded.
- **Dependencies**: `fastmcp`, `alpaca-py`, `httpx`.
- **Required API keys**: `ALPACA_API_KEY`, `ALPACA_SECRET_KEY`.
- **Limitations**: Alpaca only supports US stocks, ETFs, options, and crypto — **does not support NSE/BSE or INR delivery trading**.

### 20. `jesse-ai/jesse`
- **Purpose**: Python trading bot and backtester for cryptocurrencies.
- **Installation status**: Not installed.
- **Compatibility**: Python.
- **Integration status**: Excluded.
- **Dependencies**: Crypto exchange drivers, PostgreSQL/Redis in production mode.
- **Required API keys**: Crypto exchange keys.
- **Limitations**: Crypto-only; does not support Indian equities (NSE/BSE).

---

## Core Architecture Selected for the Indian Market AI Trading Agent

To keep `.venv` fast, deterministic, conflict-free, and focused on **INR cash-delivery NSE/BSE trading**:
1. **Market Data Engine (`trading/market_data/`)**:
   - `yfinance` (`1.8.0`, verified) for NSE (`.NS`), BSE (`.BO`), indices (`^NSEI`, `^NSEBANK`, `^BSESN`, `^CNX100`/sector proxies), fundamentals, corporate actions, and ticker news.
   - `exchange-calendars` (`4.13.4`, verified `XBOM`) + IST (`Asia/Kolkata`) session/holiday engine distinguishing `LIVE_SESSION`, `PRE_OPEN`, `POST_CLOSE`, and `CLOSED_HOLIDAY` states, plus strict stale-data detection.
   - Pluggable Authorized Indian Data Adapter interfaces for **Zerodha Kite Connect**, **Upstox API v2**, and **Angel One SmartAPI** (disabled until user supplies credentials).
2. **Technical, Fundamental, News & Quant Engines (`trading/technical_analysis/`, `fundamental_analysis/`, `news_analysis/`, `quant_research/`)**:
   - `ta` + `pandas`/`numpy`/`scipy`/`scikit-learn` for RSI, MACD, EMA, SMA, VWAP, Bollinger Bands, ATR, support/resistance, candlestick patterns, momentum, volatility, walk-forward validation, and overfitting checks.
   - News/RSS + yfinance news + RBI/macro keyword sentiment parser (grounded strictly in fetched articles, never fabricated).
3. **Multi-Agent Research & Decision System (`trading/ai_agents/`)**:
   - 7 independent specialized agents inspired by `TauricResearch/TradingAgents` & `virattt/ai-hedge-fund`:
     1. Market Research Agent
     2. Technical Analysis Agent
     3. Fundamental Analysis Agent
     4. News & Sentiment Agent
     5. Quantitative Research Agent
     6. Risk Management Agent (veto power!)
     7. Final Decision Agent (`BUY` / `SELL` / `HOLD` / `WAIT`) with dual **Professional** + **Beginner-friendly English/Hinglish** explanations and interactive **Glossary / Socratic Tutor** (`janestreet/agent_skills` pattern).
4. **Portfolio, ₹1,000 Paper Trading & Risk Engine (`trading/portfolio/`, `paper_trading/`, `risk_management/`)**:
   - Whole-share INR sizing, exact Indian delivery statutory charges (Brokerage, STT 0.1%, Exchange fees, SEBI fee, Stamp Duty 0.015%, GST 18%, DP charge), strict negative-cash prevention, global kill switch, and persistent SQLite audit trail (`trading/database/`).
5. **Backtesting Engine (`trading/backtesting/`)**:
   - Powered by **`vectorbt` (verified)** for rapid strategy parameter research + custom **Indian Delivery Event Backtester** enforcing whole-share rounding, T+1/delivery fees, slippage, out-of-sample walk-forward splits, and look-ahead bias prevention.
6. **Backend API, Automated Monitor & Dashboard (`backend/`, `frontend/`, `trading/monitoring/`)**:
   - FastAPI REST backend + automated IST market-hours/off-hours background monitor + React/Vite modern dashboard (inspired by `blackrock/advisor-center-agent-skills` opportunity-card layout).
