"""FastAPI backend serving Market Data, 7-Agent AI Research, Paper Trading, Backtesting, and Monitoring."""

from __future__ import annotations

import asyncio
import json
import logging
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from trading.ai_agents import (
    MultiAgentOrchestrator,
    MultiCategoryComparisonEngine,
    StockScanner,
    get_glossary,
)
from trading.backtesting import IndianBacktestEngine, StrategyName
from trading.broker_adapters import IndianBrokerRouter
from trading.config import IST, PROJECT_ROOT, get_settings
from trading.database import (
    AuditLogRecord,
    BacktestRunRecord,
    NotificationRecord,
    SessionLocal,
    SettingRecord,
    WatchlistRecord,
    init_db,
)
from trading.intraday import IntradayScanner, analyze_intraday_stock
from trading.market_data import INDIAN_STOCK_UNIVERSE, IndianMarketDataEngine, normalize_indian_symbol
from trading.monitoring import MarketMonitorService
from trading.options import NSE_OPTION_CONTRACTS, OptionChainQuote, analyze_option_opportunity
from trading.paper_trading import ExitMonitor, PaperOrderRequest, PaperTradingEngine
from trading.portfolio import PortfolioManager

logger = logging.getLogger(__name__)
settings = get_settings()

market_engine = IndianMarketDataEngine()
orchestrator = MultiAgentOrchestrator(market_engine=market_engine)
scanner = StockScanner(orchestrator=orchestrator)
comparison_engine = MultiCategoryComparisonEngine(market_engine=market_engine)
intraday_scanner = IntradayScanner(market_engine=market_engine)
portfolio_mgr = PortfolioManager(market_engine=market_engine, mode="paper")
paper_engine = PaperTradingEngine(market_engine=market_engine)
exit_monitor = ExitMonitor(market_engine=market_engine)
backtest_engine = IndianBacktestEngine(market_engine=market_engine)
broker_router = IndianBrokerRouter()
monitor_service = MarketMonitorService(market_engine=market_engine)


async def _background_monitor_loop() -> None:
    while True:
        await asyncio.sleep(max(60, settings.monitor_interval_seconds))
        try:
            session = market_engine.get_session_status()
            if session.is_market_open:
                await asyncio.to_thread(monitor_service.run_cycle, True)
        except Exception as exc:
            logger.debug("Background monitor cycle error: %s", exc)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    task = None
    if settings.enable_auto_monitor:
        task = asyncio.create_task(_background_monitor_loop())
    try:
        yield
    finally:
        if task:
            task.cancel()


app = FastAPI(
    title="Indian Market AI Trading Agent",
    version="0.1.0",
    description="NSE/BSE AI Research, ₹1,000 Paper Trading, Risk Management & Backtesting Assistant",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class CapitalUpdateBody(BaseModel):
    total_capital_inr: float = Field(gt=0)
    reason: str = "User wallet capital adjustment"


class KillSwitchBody(BaseModel):
    active: bool


class BacktestRequestBody(BaseModel):
    symbol: str = "ITC.NS"
    strategy: StrategyName = StrategyName.EMA_CROSSOVER
    period: str = "2y"
    initial_capital_inr: float = Field(default=1000.0, gt=0)
    include_dp_charge: bool = True


class BrokerPreviewBody(BaseModel):
    broker: str = "zerodha"
    symbol: str
    side: Literal["BUY", "SELL"]
    quantity: int = Field(gt=0)
    estimated_price: float = Field(gt=0)


class WatchlistAddBody(BaseModel):
    symbol: str
    notes: str = ""


def _get_kill_switch() -> bool:
    with SessionLocal() as db:
        rec = db.query(SettingRecord).filter(SettingRecord.key == "global_kill_switch").first()
        return bool(rec and rec.value_json.strip().lower() == "true")


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "mode": "paper",
        "live_trading_enabled": False,
        "global_kill_switch": _get_kill_switch(),
        "timezone": "Asia/Kolkata",
        "timestamp_ist": datetime.now(IST).isoformat(timespec="seconds"),
    }


@app.get("/api/market/overview")
def market_overview(include_breadth: bool = True):
    session = market_engine.get_session_status()
    indices = market_engine.get_market_indices(include_sectors=True)
    breadth = market_engine.get_market_breadth() if include_breadth else None
    feeds = market_engine.get_feed_statuses()
    return {
        "session": session.model_dump(),
        "benchmarks": [b.model_dump() for b in indices["benchmarks"]],
        "sectors": [s.model_dump() for s in indices["sectors"]],
        "breadth": breadth.model_dump() if breadth else None,
        "feeds": [f.model_dump() for f in feeds],
        "universe": [u.model_dump() for u in INDIAN_STOCK_UNIVERSE],
    }


@app.get("/api/scanner")
def run_scanner(
    symbols: str | None = Query(default=None, description="Comma-separated NSE/BSE symbols"),
    top_n: int = Query(default=10, ge=1, le=25),
):
    summary = portfolio_mgr.get_summary(fetch_live_prices=False)
    sym_list = [s.strip() for s in symbols.split(",") if s.strip()] if symbols else None
    result = scanner.scan_universe(
        symbols=sym_list,
        total_capital=summary.total_capital,
        available_cash=summary.available_cash,
        current_invested_value=summary.invested_amount,
        held_symbols={h.symbol for h in summary.holdings},
        kill_switch_active=_get_kill_switch(),
        top_n=top_n,
        include_news_rss=False,
    )
    return result.model_dump()


_modes_cache: dict[str, object] = {"ts": 0.0, "cap": None, "cash": None, "data": None}


@app.get("/api/trading-modes/evaluate")
def evaluate_trading_modes(symbols: str | None = Query(default=None), force: bool = Query(default=False)):
    """Evaluate Equity Delivery, Equity Intraday (5m/15m/60m), CALL Options, and PUT Options together."""
    import time as _time

    summary = portfolio_mgr.get_summary(fetch_live_prices=False)
    now_m = _time.monotonic()
    if (
        not force
        and not symbols
        and _modes_cache["data"] is not None
        and (now_m - float(_modes_cache["ts"])) < 45.0
        and _modes_cache["cap"] == summary.total_capital
        and _modes_cache["cash"] == summary.available_cash
    ):
        return _modes_cache["data"]

    sym_list = [s.strip() for s in symbols.split(",") if s.strip()] if symbols else None
    held_deliv = {h.symbol for h in summary.holdings if h.trade_category == "EQUITY_DELIVERY"}
    held_intra = {h.symbol: h.quantity for h in summary.holdings if h.trade_category == "EQUITY_INTRADAY"}
    res = comparison_engine.evaluate_all_modes(
        total_capital=summary.total_capital,
        available_cash=summary.available_cash,
        current_invested_value=summary.invested_amount,
        held_delivery_symbols=held_deliv,
        held_intraday_map=held_intra,
        kill_switch_active=_get_kill_switch(),
        symbols=sym_list,
    )
    payload = res.model_dump()
    if not symbols:
        _modes_cache["ts"] = now_m
        _modes_cache["cap"] = summary.total_capital
        _modes_cache["cash"] = summary.available_cash
        _modes_cache["data"] = payload
    return payload


@app.get("/api/intraday/scan")
def scan_intraday(symbols: str | None = Query(default=None), top_n: int = Query(default=8, ge=1, le=20)):
    summary = portfolio_mgr.get_summary(fetch_live_prices=False)
    sym_list = [s.strip() for s in symbols.split(",") if s.strip()] if symbols else comparison_engine.DEFAULT_SCAN_SYMBOLS
    held_intra = {h.symbol: h.quantity for h in summary.holdings if h.trade_category == "EQUITY_INTRADAY"}
    items = intraday_scanner.scan(
        symbols=sym_list,
        available_cash=summary.available_cash,
        total_capital=summary.total_capital,
        held_intraday_map=held_intra,
        kill_switch_active=_get_kill_switch(),
        top_n=top_n,
    )
    return {"opportunities": [i.model_dump() for i in items], "available_cash_inr": summary.available_cash}


@app.post("/api/options/evaluate")
def evaluate_option_contract(
    underlying: str = Query(default="NIFTY"),
    direction: Literal["CALL", "PUT"] = Query(default="CALL"),
    verified_quote: OptionChainQuote | None = None,
):
    """Evaluate CALL BUY or PUT BUY using real NSE lot specs & verified option-chain quote (if supplied)."""
    summary = portfolio_mgr.get_summary(fetch_live_prices=False)
    res = analyze_option_opportunity(
        underlying=underlying,
        direction=direction,
        available_cash=summary.available_cash,
        market_engine=market_engine,
        verified_quote=verified_quote,
        kill_switch_active=_get_kill_switch(),
    )
    return {
        "recommendation": res.model_dump(),
        "contracts": {k: v.model_dump() for k, v in NSE_OPTION_CONTRACTS.items()},
    }


@app.get("/api/research/{symbol}")
def research_stock(symbol: str, include_news_rss: bool = True):
    summary = portfolio_mgr.get_summary(fetch_live_prices=False)
    held_syms = {h.symbol for h in summary.holdings}
    norm_sym, _, _ = normalize_indian_symbol(symbol)
    rec = orchestrator.analyze_stock(
        raw_symbol=norm_sym,
        total_capital=summary.total_capital,
        available_cash=summary.available_cash,
        current_invested_value=summary.invested_amount,
        current_holdings_count=len(summary.holdings),
        already_held_symbol=(norm_sym in held_syms),
        daily_realised_loss=min(0.0, summary.realised_pnl),
        kill_switch_active=_get_kill_switch(),
        include_news_rss=include_news_rss,
        persist_reports=True,
    )
    df_chart, _, _, _ = market_engine.get_ohlcv(norm_sym, period="6mo", interval="1d")
    chart_points = []
    if not df_chart.empty:
        for idx, row in df_chart.tail(90).iterrows():
            chart_points.append(
                {
                    "date": str(idx.date()),
                    "open": round(float(row["Open"]), 2),
                    "high": round(float(row["High"]), 2),
                    "low": round(float(row["Low"]), 2),
                    "close": round(float(row["Close"]), 2),
                    "volume": int(row["Volume"]) if "Volume" in row else 0,
                }
            )
    return {"recommendation": rec.model_dump(), "chart": chart_points}


@app.get("/api/portfolio")
def get_portfolio():
    summary = portfolio_mgr.get_summary(fetch_live_prices=True)
    return {
        "summary": summary.model_dump(),
        "transactions": portfolio_mgr.get_transactions(limit=40),
        "orders": portfolio_mgr.get_orders(limit=40),
    }


@app.post("/api/portfolio/capital")
def update_capital(body: CapitalUpdateBody):
    try:
        updated = portfolio_mgr.set_capital(body.total_capital_inr, reason=body.reason)
        return {"ok": True, "summary": updated.model_dump()}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/paper/order")
def place_paper_order(req: PaperOrderRequest):
    res = paper_engine.place_order(req)
    return res.model_dump()


@app.get("/api/paper/exit-monitor")
def check_exits(include_news: bool = True):
    alerts = exit_monitor.check_holdings(mode="paper", include_news=include_news, create_notifications=False)
    return {"alerts": [a.model_dump() for a in alerts]}


@app.post("/api/backtest")
def run_backtest(body: BacktestRequestBody):
    try:
        rep = backtest_engine.run_backtest(
            raw_symbol=body.symbol,
            strategy=body.strategy,
            period=body.period,
            initial_capital=body.initial_capital_inr,
            include_dp_charge=body.include_dp_charge,
            persist=True,
        )
        return rep.model_dump()
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/backtest/compare")
def compare_backtests(
    symbol: str = "ITC.NS",
    period: str = "2y",
    initial_capital_inr: float = Query(default=1000.0, gt=0),
):
    try:
        reports = backtest_engine.compare_strategies(symbol, period=period, initial_capital=initial_capital_inr)
        return {
            "symbol": symbol,
            "comparisons": [
                {
                    "strategy_name": r.strategy_name,
                    "total_return_pct": r.total_return_pct,
                    "net_profit_inr": r.net_profit_inr,
                    "max_drawdown_pct": r.max_drawdown_pct,
                    "win_rate_pct": r.win_rate_pct,
                    "sharpe_ratio": r.sharpe_ratio,
                    "num_trades": r.num_trades,
                    "total_charges_inr": r.total_charges_inr,
                    "profit_factor": r.profit_factor,
                }
                for r in reports
            ],
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/backtest/history")
def backtest_history(limit: int = 15):
    with SessionLocal() as db:
        rows = db.query(BacktestRunRecord).order_by(BacktestRunRecord.id.desc()).limit(limit).all()
        return {
            "runs": [
                {
                    "id": r.id,
                    "symbol": r.symbol,
                    "strategy_name": r.strategy_name,
                    "initial_capital": r.initial_capital,
                    "total_return_pct": r.total_return_pct,
                    "net_profit_inr": r.net_profit_inr,
                    "max_drawdown_pct": r.max_drawdown_pct,
                    "win_rate_pct": r.win_rate_pct,
                    "sharpe_ratio": r.sharpe_ratio,
                    "num_trades": r.num_trades,
                    "created_at": r.created_at.isoformat() if r.created_at else "",
                }
                for r in rows
            ]
        }


@app.get("/api/notifications")
def list_notifications(limit: int = 40):
    with SessionLocal() as db:
        rows = db.query(NotificationRecord).order_by(NotificationRecord.id.desc()).limit(limit).all()
        return {
            "notifications": [
                {
                    "id": n.id,
                    "category": n.category,
                    "severity": n.severity,
                    "symbol": n.symbol,
                    "title": n.title,
                    "message": n.message,
                    "is_read": n.is_read,
                    "created_at": n.created_at.isoformat() if n.created_at else "",
                }
                for n in rows
            ]
        }


@app.post("/api/notifications/{notif_id}/read")
def mark_notification_read(notif_id: int):
    with SessionLocal() as db:
        n = db.query(NotificationRecord).filter(NotificationRecord.id == notif_id).first()
        if not n:
            raise HTTPException(status_code=404, detail="Notification not found")
        n.is_read = True
        db.commit()
    return {"ok": True}


@app.post("/api/monitor/run")
def trigger_monitor():
    rep = monitor_service.run_cycle(create_notifications=True)
    return rep.model_dump()


@app.get("/api/settings")
def get_app_settings():
    return {
        "trading_mode": "paper",
        "live_trading_enabled": False,
        "global_kill_switch": _get_kill_switch(),
        "risk_limits": {
            "max_risk_per_trade_pct": settings.max_risk_per_trade_pct * 100,
            "max_position_pct": settings.max_position_pct * 100,
            "max_portfolio_exposure_pct": settings.max_portfolio_exposure_pct * 100,
            "max_simultaneous_holdings": settings.max_simultaneous_holdings,
            "min_risk_reward_ratio": settings.min_risk_reward_ratio,
            "min_avg_daily_volume": settings.min_avg_daily_volume,
            "min_share_price_inr": settings.min_share_price_inr,
        },
        "brokers": [b.model_dump() for b in broker_router.get_broker_statuses()],
        "feeds": [f.model_dump() for f in market_engine.get_feed_statuses()],
        "llm_configured": bool(settings.gemini_api_key or settings.openai_api_key or settings.anthropic_api_key),
    }


@app.post("/api/settings/kill-switch")
def toggle_kill_switch(body: KillSwitchBody):
    with SessionLocal() as db:
        rec = db.query(SettingRecord).filter(SettingRecord.key == "global_kill_switch").first()
        val = "true" if body.active else "false"
        if rec:
            rec.value_json = val
        else:
            db.add(SettingRecord(key="global_kill_switch", value_json=val))
        db.add(
            AuditLogRecord(
                actor="USER",
                action="KILL_SWITCH_TOGGLE",
                target="global",
                status="ACTIVE" if body.active else "INACTIVE",
                details_json=json.dumps({"active": body.active}),
            )
        )
        db.commit()
    return {"global_kill_switch": body.active}


@app.post("/api/broker/preview")
def preview_broker_order(body: BrokerPreviewBody):
    prev = broker_router.preview_live_order(
        body.broker, body.symbol, body.side, body.quantity, body.estimated_price
    )
    return prev.model_dump()


@app.get("/api/watchlist")
def get_watchlist():
    with SessionLocal() as db:
        rows = db.query(WatchlistRecord).order_by(WatchlistRecord.added_at.desc()).all()
        return {"watchlist": [{"symbol": r.symbol, "exchange": r.exchange, "notes": r.notes} for r in rows]}


@app.post("/api/watchlist")
def add_watchlist(body: WatchlistAddBody):
    sym, _, ex = normalize_indian_symbol(body.symbol)
    with SessionLocal() as db:
        existing = db.query(WatchlistRecord).filter(WatchlistRecord.symbol == sym).first()
        if not existing:
            db.add(WatchlistRecord(symbol=sym, exchange=ex, notes=body.notes))
            db.commit()
    return {"symbol": sym, "exchange": ex}


@app.get("/api/glossary")
def glossary():
    return {"terms": [t.model_dump() for t in get_glossary()]}


# Serve built frontend SPA when present
_FRONTEND_DIST = PROJECT_ROOT / "frontend" / "dist"
if _FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=str(_FRONTEND_DIST / "assets")), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found")
        index_file = _FRONTEND_DIST / "index.html"
        if index_file.exists():
            return FileResponse(str(index_file))
        raise HTTPException(status_code=404, detail="Frontend not built")
