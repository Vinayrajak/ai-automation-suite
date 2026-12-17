"""Automatic Indian Stock Discovery & Ranked Scanner."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

from pydantic import BaseModel, Field

from trading.ai_agents.orchestrator import FinalTradeRecommendation, MultiAgentOrchestrator
from trading.config import IST
from trading.market_data.universe import INDIAN_STOCK_UNIVERSE


class ShortlistItem(BaseModel):
    rank: int
    company_name: str
    symbol: str
    exchange: str
    latest_verified_price: float | None
    market_trend: str
    technical_summary: dict
    fundamental_summary: dict
    ai_recommendation: str
    candidate_status: str
    is_actionable: bool
    suggested_entry_range: str
    suggested_stop_loss: float | None
    target_prices: list[float]
    risk_reward_ratio: float | None
    confidence_score: float
    suggested_quantity: int
    estimated_investment_inr: float
    reasons_for_recommendation: list[str]
    main_risks: list[str]
    simple_explanation: str
    data_timestamp_ist: str
    data_quality: str


class ScannerResult(BaseModel):
    scanned_count: int
    actionable_count: int
    overall_guidance: str  # OPPORTUNITIES_FOUND | WAIT_NO_QUALITY_SETUP
    message: str
    timestamp_ist: str
    shortlist: list[ShortlistItem] = Field(default_factory=list)


class StockScanner:
    """Scans liquid NSE/BSE stocks and builds a ranked, budget-aware shortlist."""

    def __init__(self, orchestrator: MultiAgentOrchestrator | None = None) -> None:
        self.orchestrator = orchestrator or MultiAgentOrchestrator()

    def scan_universe(
        self,
        symbols: list[str] | None = None,
        total_capital: float = 1000.0,
        available_cash: float = 1000.0,
        current_invested_value: float = 0.0,
        held_symbols: set[str] | None = None,
        kill_switch_active: bool = False,
        top_n: int = 10,
        include_news_rss: bool = False,  # Fast scan skips external RSS per stock; deep analyze includes RSS
    ) -> ScannerResult:
        target_symbols = symbols or [s.symbol for s in INDIAN_STOCK_UNIVERSE]
        held = held_symbols or set()

        def _eval(sym: str) -> FinalTradeRecommendation:
            return self.orchestrator.analyze_stock(
                raw_symbol=sym,
                total_capital=total_capital,
                available_cash=available_cash,
                current_invested_value=current_invested_value,
                current_holdings_count=len(held),
                already_held_symbol=(sym in held),
                kill_switch_active=kill_switch_active,
                include_news_rss=include_news_rss,
                persist_reports=False,
            )

        with ThreadPoolExecutor(max_workers=5) as pool:
            recs = list(pool.map(_eval, target_symbols))

        # Rank: actionable BUY first, then higher confidence & affordability within capital
        recs.sort(
            key=lambda r: (
                1 if r.is_actionable and r.signal == "BUY" else 0,
                1 if (r.current_price is not None and r.current_price <= available_cash) else 0,
                r.confidence_score,
            ),
            reverse=True,
        )

        shortlist: list[ShortlistItem] = []
        for idx, r in enumerate(recs[:top_n], start=1):
            t_rep = r.technical_report
            f_rep = r.fundamental_report
            snap = f_rep.snapshot if f_rep else None

            targets = [t for t in [r.target_1, r.target_2] if t is not None]
            entry_rng = (
                f"₹{r.suggested_entry_low:.2f} – ₹{r.suggested_entry_high:.2f}"
                if r.suggested_entry_low and r.suggested_entry_high
                else "N/A"
            )

            shortlist.append(
                ShortlistItem(
                    rank=idx,
                    company_name=r.stock_name,
                    symbol=r.symbol,
                    exchange=r.exchange,
                    latest_verified_price=r.current_price,
                    market_trend=r.market_trend,
                    technical_summary={
                        "stance": t_rep.stance if t_rep else "N/A",
                        "score": t_rep.score if t_rep else None,
                        "rsi_14": t_rep.rsi_14 if t_rep else None,
                        "macd_hist": t_rep.macd_hist if t_rep else None,
                        "trend": t_rep.trend_label if t_rep else "N/A",
                        "atr_14": t_rep.atr_14 if t_rep else None,
                    },
                    fundamental_summary={
                        "stance": f_rep.stance if f_rep else "N/A",
                        "score": f_rep.score if f_rep else None,
                        "pe_ratio": snap.pe_ratio if snap else None,
                        "roe_pct": snap.roe_pct if snap else None,
                        "debt_to_equity": snap.debt_to_equity if snap else None,
                    },
                    ai_recommendation=r.signal,
                    candidate_status=r.candidate_status,
                    is_actionable=r.is_actionable,
                    suggested_entry_range=entry_rng,
                    suggested_stop_loss=r.stop_loss,
                    target_prices=targets,
                    risk_reward_ratio=r.risk_reward_ratio,
                    confidence_score=r.confidence_score,
                    suggested_quantity=r.suggested_quantity,
                    estimated_investment_inr=r.estimated_investment_inr,
                    reasons_for_recommendation=r.supporting_factors[:4],
                    main_risks=r.main_risks[:4],
                    simple_explanation=r.simple_explanation,
                    data_timestamp_ist=r.data_timestamp_ist,
                    data_quality=r.data_quality,
                )
            )

        actionable_count = sum(1 for item in shortlist if item.is_actionable and item.ai_recommendation == "BUY")
        if actionable_count > 0:
            guidance = "OPPORTUNITIES_FOUND"
            msg = f"Found {actionable_count} actionable BUY candidate(s) fitting ₹{available_cash:.2f} available cash and strict risk rules."
        else:
            guidance = "WAIT_NO_QUALITY_SETUP"
            msg = "No high-conviction stock passed all technical, fundamental, and ₹1,000 risk checks right now. Recommendation: WAIT."

        return ScannerResult(
            scanned_count=len(target_symbols),
            actionable_count=actionable_count,
            overall_guidance=guidance,
            message=msg,
            timestamp_ist=datetime.now(IST).isoformat(timespec="seconds"),
            shortlist=shortlist,
        )
