"""Unified Multi-Category Comparison Engine: Equity Delivery vs Equity Intraday vs CALL BUY vs PUT BUY."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field

from trading.ai_agents.orchestrator import MultiAgentOrchestrator
from trading.config import IST
from trading.intraday import IntradayOpportunity, IntradayScanner
from trading.market_data import IndianMarketDataEngine
from trading.options import OptionChainQuote, OptionRecommendation, analyze_option_opportunity


class UnifiedOpportunityCard(BaseModel):
    trading_category: str  # EQUITY DELIVERY BUY | EQUITY INTRADAY BUY | EQUITY INTRADAY SELL | CALL OPTION BUY | PUT OPTION BUY | NO TRADE
    instrument_name: str
    symbol: str
    exchange: str
    is_actionable: bool
    entry_price: float | None = None
    entry_range: str = "N/A"
    quantity_or_lots: int = 0
    unit_label: str = "shares"  # shares | lots
    lot_size: int = 1
    investment_required_inr: float = 0.0
    stop_loss: float | None = None
    targets: list[float] = Field(default_factory=list)
    max_loss_inr: float = 0.0
    estimated_charges_inr: float = 0.0
    risk_reward_ratio: float | None = None
    expiry_date: str | None = None
    strike_price: float | None = None
    confidence_score: float = 0.0
    supporting_factors: list[str] = Field(default_factory=list)
    risks_and_rejections: list[str] = Field(default_factory=list)
    professional_analysis: str
    simple_explanation: str
    data_source: str
    data_quality: str
    data_timestamp_ist: str


class TradingModeComparisonResult(BaseModel):
    user_capital_inr: float
    available_cash_inr: float
    market_outlook: str
    best_opportunity: UnifiedOpportunityCard
    fallback_triggered: bool = False
    fallback_reason: str = ""
    equity_delivery_candidates: list[UnifiedOpportunityCard] = Field(default_factory=list)
    equity_intraday_candidates: list[UnifiedOpportunityCard] = Field(default_factory=list)
    call_option_analysis: list[UnifiedOpportunityCard] = Field(default_factory=list)
    put_option_analysis: list[UnifiedOpportunityCard] = Field(default_factory=list)
    agent_synthesis_note: str
    timestamp_ist: str


class MultiCategoryComparisonEngine:
    """Evaluates Equity Delivery, Equity Intraday, CALL Options, and PUT Options across the 7-agent pipeline."""

    DEFAULT_SCAN_SYMBOLS = [
        "ITC.NS", "SBIN.NS", "GAIL.NS", "WIPRO.NS", "NTPC.NS",
        "BEL.NS", "NHPC.NS", "PNB.NS", "IOC.NS", "BANKBARODA.NS", "FEDERALBNK.NS",
    ]
    DEFAULT_OPTION_UNDERLYINGS = ["NIFTY", "BANKNIFTY", "ITC", "SBIN"]

    def __init__(self, market_engine: IndianMarketDataEngine | None = None) -> None:
        self.engine = market_engine or IndianMarketDataEngine()
        self.orchestrator = MultiAgentOrchestrator(market_engine=self.engine)
        self.intraday_scanner = IntradayScanner(market_engine=self.engine)

    @staticmethod
    def _option_to_card(opt: OptionRecommendation, requested_cat: str) -> UnifiedOpportunityCard:
        targets = [t for t in [opt.target_1_premium, opt.target_2_premium] if t is not None]
        name = f"{opt.underlying} {int(opt.strike_price) if opt.strike_price else ''} {opt.option_type}".strip()
        return UnifiedOpportunityCard(
            trading_category=opt.trading_category if opt.is_actionable else f"NO TRADE ({requested_cat})",
            instrument_name=name,
            symbol=opt.yf_symbol,
            exchange=opt.exchange,
            is_actionable=opt.is_actionable,
            entry_price=opt.option_premium,
            entry_range=f"₹{opt.option_premium:.2f}" if opt.option_premium else "N/A (No Live Chain)",
            quantity_or_lots=opt.affordable_lots,
            unit_label="lots",
            lot_size=opt.lot_size,
            investment_required_inr=opt.total_capital_required_inr,
            stop_loss=opt.stop_loss_premium,
            targets=targets,
            max_loss_inr=opt.max_premium_loss_inr,
            estimated_charges_inr=opt.estimated_charges_inr,
            risk_reward_ratio=opt.risk_reward_ratio,
            expiry_date=opt.expiry_date,
            strike_price=opt.strike_price,
            confidence_score=opt.confidence_score,
            supporting_factors=opt.supporting_factors,
            risks_and_rejections=opt.risks_and_rejections,
            professional_analysis=opt.professional_analysis,
            simple_explanation=opt.simple_explanation,
            data_source=opt.data_source,
            data_quality=opt.data_quality,
            data_timestamp_ist=opt.data_timestamp_ist,
        )

    @staticmethod
    def _intraday_to_card(intr: IntradayOpportunity) -> UnifiedOpportunityCard:
        targets = [t for t in [intr.target_1, intr.target_2] if t is not None]
        return UnifiedOpportunityCard(
            trading_category=intr.trading_category,
            instrument_name=f"{intr.company_name} ({intr.symbol})",
            symbol=intr.symbol,
            exchange=intr.exchange,
            is_actionable=intr.is_actionable,
            entry_price=intr.entry_price,
            entry_range=intr.entry_range,
            quantity_or_lots=intr.suggested_quantity,
            unit_label="shares",
            lot_size=1,
            investment_required_inr=intr.investment_required_inr,
            stop_loss=intr.stop_loss,
            targets=targets,
            max_loss_inr=intr.max_loss_inr,
            estimated_charges_inr=intr.estimated_charges_inr,
            risk_reward_ratio=intr.risk_reward_ratio,
            confidence_score=intr.confidence_score,
            supporting_factors=intr.supporting_factors,
            risks_and_rejections=intr.risks_and_rejections,
            professional_analysis=intr.professional_analysis,
            simple_explanation=intr.simple_explanation,
            data_source=intr.data_source,
            data_quality=intr.data_quality,
            data_timestamp_ist=intr.data_timestamp_ist,
        )

    def evaluate_all_modes(
        self,
        *,
        total_capital: float = 1000.0,
        available_cash: float = 1000.0,
        current_invested_value: float = 0.0,
        held_delivery_symbols: set[str] | None = None,
        held_intraday_map: dict[str, int] | None = None,
        kill_switch_active: bool = False,
        verified_option_quotes: list[OptionChainQuote] | None = None,
        symbols: list[str] | None = None,
    ) -> TradingModeComparisonResult:
        now_ist = datetime.now(IST).isoformat(timespec="seconds")
        target_syms = symbols or self.DEFAULT_SCAN_SYMBOLS
        held_deliv = held_delivery_symbols or set()
        held_intra = held_intraday_map or {}

        # Market outlook from NIFTY 50
        indices = self.engine.get_market_indices(include_sectors=False)["benchmarks"]
        nifty = next((b for b in indices if b.symbol == "^NSEI"), None)
        if nifty and nifty.change_pct is not None:
            outlook = "Bullish" if nifty.change_pct >= 0.25 else ("Bearish" if nifty.change_pct <= -0.35 else "Sideways / Selective")
        else:
            outlook = "Sideways / Selective"

        # 1. Evaluate CALL & PUT options (strict verified chain & lot affordability)
        quotes_by_key: dict[tuple[str, str], OptionChainQuote] = {}
        for vq in (verified_option_quotes or []):
            quotes_by_key[(vq.underlying.upper(), vq.option_type.upper())] = vq

        call_cards: list[UnifiedOpportunityCard] = []
        put_cards: list[UnifiedOpportunityCard] = []
        for und in self.DEFAULT_OPTION_UNDERLYINGS:
            c_res = analyze_option_opportunity(
                und,
                direction="CALL",
                available_cash=available_cash,
                market_engine=self.engine,
                verified_quote=quotes_by_key.get((und, "CE")),
                kill_switch_active=kill_switch_active,
            )
            p_res = analyze_option_opportunity(
                und,
                direction="PUT",
                available_cash=available_cash,
                market_engine=self.engine,
                verified_quote=quotes_by_key.get((und, "PE")),
                kill_switch_active=kill_switch_active,
            )
            call_cards.append(self._option_to_card(c_res, "CALL OPTION BUY"))
            put_cards.append(self._option_to_card(p_res, "PUT OPTION BUY"))

        options_actionable = any(c.is_actionable for c in call_cards + put_cards)
        fallback_triggered = not options_actionable
        fallback_reason = (
            f"Options (CALL/PUT) unavailable or unaffordable on ₹{available_cash:.2f} capital with NSE lot sizes; "
            "automatically evaluating cash-funded Equity Intraday & Equity Delivery."
            if fallback_triggered
            else ""
        )

        # 2. Evaluate Equity Intraday (5m, 15m, 60m)
        intra_raw = self.intraday_scanner.scan(
            symbols=target_syms,
            available_cash=available_cash,
            total_capital=total_capital,
            held_intraday_map=held_intra,
            kill_switch_active=kill_switch_active,
            top_n=6,
        )
        intraday_cards = [self._intraday_to_card(i) for i in intra_raw]

        # 3. Evaluate Equity Delivery (7-Agent pipeline)
        delivery_cards: list[UnifiedOpportunityCard] = []
        for sym in target_syms[:6]:
            rec = self.orchestrator.analyze_stock(
                raw_symbol=sym,
                total_capital=total_capital,
                available_cash=available_cash,
                current_invested_value=current_invested_value,
                current_holdings_count=len(held_deliv),
                already_held_symbol=(sym in held_deliv),
                kill_switch_active=kill_switch_active,
                include_news_rss=False,
                persist_reports=False,
            )
            cat = "EQUITY DELIVERY BUY" if (rec.is_actionable and rec.signal == "BUY") else "NO TRADE"
            targets = [t for t in [rec.target_1, rec.target_2] if t is not None]
            delivery_cards.append(
                UnifiedOpportunityCard(
                    trading_category=cat,
                    instrument_name=f"{rec.stock_name} ({rec.symbol})",
                    symbol=rec.symbol,
                    exchange=rec.exchange,
                    is_actionable=(cat == "EQUITY DELIVERY BUY"),
                    entry_price=rec.current_price,
                    entry_range=(
                        f"₹{rec.suggested_entry_low:.2f} – ₹{rec.suggested_entry_high:.2f}"
                        if rec.suggested_entry_low and rec.suggested_entry_high
                        else "N/A"
                    ),
                    quantity_or_lots=rec.suggested_quantity,
                    unit_label="shares",
                    lot_size=1,
                    investment_required_inr=rec.estimated_investment_inr,
                    stop_loss=rec.stop_loss,
                    targets=targets,
                    max_loss_inr=rec.max_planned_loss_inr,
                    estimated_charges_inr=rec.estimated_charges_inr,
                    risk_reward_ratio=rec.risk_reward_ratio,
                    confidence_score=rec.confidence_score,
                    supporting_factors=rec.supporting_factors[:4],
                    risks_and_rejections=rec.main_risks[:4],
                    professional_analysis=rec.professional_analysis,
                    simple_explanation=rec.simple_explanation,
                    data_source=rec.data_source,
                    data_quality=rec.data_quality,
                    data_timestamp_ist=rec.data_timestamp_ist,
                )
            )
        delivery_cards.sort(key=lambda c: (1 if c.is_actionable else 0, c.confidence_score), reverse=True)

        # 4. Final Decision Agent Selection across ALL categories
        all_actionable = [c for c in (call_cards + put_cards + intraday_cards + delivery_cards) if c.is_actionable]
        if all_actionable:
            # Prefer highest net-of-charges confidence & risk-reward fit
            best = max(
                all_actionable,
                key=lambda c: (
                    c.confidence_score + (3.0 if c.trading_category == "EQUITY INTRADAY BUY" and total_capital <= 2000 else 0.0),
                    c.risk_reward_ratio or 0.0,
                ),
            )
            synthesis = (
                f"Selected {best.trading_category}: {best.instrument_name} (Conf {best.confidence_score}/100, "
                f"Investment ₹{best.investment_required_inr:.2f}, Charges ₹{best.estimated_charges_inr:.2f}). "
                f"{fallback_reason}"
            ).strip()
        else:
            best = UnifiedOpportunityCard(
                trading_category="NO TRADE",
                instrument_name="WAIT — Preserve Capital",
                symbol="CASH_INR",
                exchange="NSE/BSE",
                is_actionable=False,
                investment_required_inr=0.0,
                max_loss_inr=0.0,
                estimated_charges_inr=0.0,
                confidence_score=0.0,
                risks_and_rejections=[
                    "No candidate across Equity Delivery, Equity Intraday, CALL Options, or PUT Options passed all risk & affordability checks."
                ],
                professional_analysis="All 3 trading categories failed strict risk/affordability/trend validation. Recommended action: WAIT.",
                simple_explanation="Abhi Equity Delivery, Equity Intraday aur Options teeno mein koi high-quality safe trade nahi mil raha. Apna ₹1,000 cash safe rakhein aur WAIT karein.",
                data_source="7-Agent Unified Comparison Engine",
                data_quality="VERIFIED",
                data_timestamp_ist=now_ist,
            )
            synthesis = "Final Decision Agent rejected all categories to protect capital. Explicit recommendation: WAIT."

        return TradingModeComparisonResult(
            user_capital_inr=total_capital,
            available_cash_inr=available_cash,
            market_outlook=outlook,
            best_opportunity=best,
            fallback_triggered=fallback_triggered,
            fallback_reason=fallback_reason,
            equity_delivery_candidates=delivery_cards,
            equity_intraday_candidates=intraday_cards,
            call_option_analysis=call_cards,
            put_option_analysis=put_cards,
            agent_synthesis_note=synthesis,
            timestamp_ist=now_ist,
        )
