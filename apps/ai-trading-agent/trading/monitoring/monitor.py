"""Automated IST Market Monitor (live session monitoring + off-hours summary/watchlist)."""

from __future__ import annotations

import logging
from datetime import datetime

from pydantic import BaseModel, Field

from trading.ai_agents import StockScanner
from trading.config import IST
from trading.database import NotificationRecord, SessionLocal
from trading.market_data import IndianMarketDataEngine
from trading.paper_trading import ExitMonitor
from trading.portfolio import PortfolioManager

logger = logging.getLogger(__name__)


class MonitorCycleReport(BaseModel):
    run_at_ist: str
    market_session_state: str
    is_market_open: bool
    mode_executed: str  # LIVE_SESSION_MONITOR | OFF_HOURS_SUMMARY
    holdings_checked: int
    exit_alerts_triggered: int
    watchlist_candidates: list[str] = Field(default_factory=list)
    summary_message: str


class MarketMonitorService:
    """Runs periodic market & portfolio checks respecting IST market hours and rate limits."""

    def __init__(self, market_engine: IndianMarketDataEngine | None = None) -> None:
        self.engine = market_engine or IndianMarketDataEngine()
        self.portfolio = PortfolioManager(market_engine=self.engine)
        self.exit_monitor = ExitMonitor(market_engine=self.engine)
        self.scanner = StockScanner()

    def run_cycle(self, create_notifications: bool = True) -> MonitorCycleReport:
        session = self.engine.get_session_status()
        now_ist = datetime.now(IST).isoformat(timespec="seconds")
        summary = self.portfolio.get_summary(fetch_live_prices=True)

        alerts = self.exit_monitor.check_holdings(
            mode="paper",
            include_news=True,
            create_notifications=create_notifications,
        )
        actionable_exits = [a for a in alerts if a.action_recommendation in ("SELL", "PARTIAL SELL", "REVISE STOP-LOSS")]

        # Scan top affordable subset to keep API calls light & rate-limit friendly
        subset = ["ITC.NS", "SBIN.NS", "NTPC.NS", "POWERGRID.NS", "BEL.NS", "WIPRO.NS", "ONGC.NS", "COALINDIA.NS"]
        scan = self.scanner.scan_universe(
            symbols=subset,
            total_capital=summary.total_capital,
            available_cash=summary.available_cash,
            current_invested_value=summary.invested_amount,
            held_symbols={h.symbol for h in summary.holdings},
            top_n=4,
            include_news_rss=False,
        )
        watchlist = [f"{s.symbol} ({s.ai_recommendation}, Conf {s.confidence_score})" for s in scan.shortlist]

        if session.is_market_open:
            mode_exec = "LIVE_SESSION_MONITOR"
            msg = (
                f"Live IST monitor checked {len(alerts)} holding(s) ({len(actionable_exits)} exit alert(s)). "
                f"Top watchlist: {', '.join(watchlist[:3])}."
            )
        else:
            mode_exec = "OFF_HOURS_SUMMARY"
            indices = self.engine.get_market_indices(include_sectors=False)["benchmarks"]
            nifty = next((i for i in indices if i.symbol == "^NSEI"), None)
            nifty_str = f"NIFTY 50: {nifty.last_price} ({nifty.change_pct:+.2f}%)" if nifty and nifty.last_price else "NIFTY 50: N/A"
            msg = (
                f"Off-hours summary ({session.session_label}): {nifty_str}. "
                f"Next session opens {session.next_open_ist}. Prepared watchlist: {', '.join(watchlist[:3])}."
            )
            if create_notifications:
                with SessionLocal() as db:
                    # Avoid spamming duplicate off-hours market summaries in the same day
                    recent = (
                        db.query(NotificationRecord)
                        .filter(NotificationRecord.category == "MARKET")
                        .order_by(NotificationRecord.id.desc())
                        .first()
                    )
                    today_str = datetime.now(IST).date().isoformat()
                    already_today = bool(recent and recent.created_at and recent.created_at.date().isoformat() == today_str)
                    if not already_today:
                        db.add(
                            NotificationRecord(
                                category="MARKET",
                                severity="INFO",
                                title="Market Summary & Next-Session Watchlist",
                                message=msg,
                            )
                        )
                        db.commit()

        return MonitorCycleReport(
            run_at_ist=now_ist,
            market_session_state=session.state.value,
            is_market_open=session.is_market_open,
            mode_executed=mode_exec,
            holdings_checked=len(alerts),
            exit_alerts_triggered=len(actionable_exits),
            watchlist_candidates=watchlist,
            summary_message=msg,
        )
