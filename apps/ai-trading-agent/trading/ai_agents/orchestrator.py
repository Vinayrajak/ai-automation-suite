"""7-Agent AI Research & Decision System for Indian Equities."""

from __future__ import annotations

import json
import logging
from datetime import datetime
from typing import Any

import httpx
from pydantic import BaseModel, Field

from trading.config import IST, get_settings
from trading.database import AgentReportRecord, RecommendationRecord, SessionLocal
from trading.fundamental_analysis import FundamentalReport, analyze_fundamentals
from trading.market_data import DataQuality, IndianMarketDataEngine, MarketQuote
from trading.news_analysis import NewsSentimentReport, analyze_news_sentiment
from trading.quant_research import QuantResearchReport, evaluate_quant_research
from trading.risk_management import RiskAssessment, RiskManager
from trading.technical_analysis import TechnicalReport, analyze_technicals

logger = logging.getLogger(__name__)


class AgentFinding(BaseModel):
    agent_name: str
    stance: str            # BULLISH | NEUTRAL | BEARISH | APPROVED | REJECTED
    confidence: float      # 0 to 100
    summary: str
    supporting_points: list[str] = Field(default_factory=list)
    opposing_points: list[str] = Field(default_factory=list)
    metrics: dict[str, Any] = Field(default_factory=dict)


class FinalTradeRecommendation(BaseModel):
    stock_name: str
    symbol: str
    exchange: str
    signal: str                  # BUY | SELL | HOLD | WAIT
    candidate_status: str        # ACTIONABLE_SIGNAL | RESEARCH_CANDIDATE_ONLY | REJECTED_BY_RISK | WAIT_NO_SIGNAL
    is_actionable: bool
    current_price: float | None = None
    suggested_entry_low: float | None = None
    suggested_entry_high: float | None = None
    stop_loss: float | None = None
    target_1: float | None = None
    target_2: float | None = None
    suggested_quantity: int = 0
    estimated_investment_inr: float = 0.0
    estimated_charges_inr: float = 0.0
    max_planned_loss_inr: float = 0.0
    potential_profit_inr: float = 0.0
    risk_reward_ratio: float | None = None
    confidence_score: float = 0.0
    market_trend: str = "NEUTRAL"
    supporting_factors: list[str] = Field(default_factory=list)
    opposing_factors: list[str] = Field(default_factory=list)
    professional_analysis: str
    simple_explanation: str
    main_risks: list[str] = Field(default_factory=list)
    data_source: str
    data_quality: str
    data_timestamp_ist: str
    agent_reports: list[AgentFinding] = Field(default_factory=list)
    technical_report: TechnicalReport | None = None
    fundamental_report: FundamentalReport | None = None
    news_report: NewsSentimentReport | None = None
    quant_report: QuantResearchReport | None = None
    risk_assessment: RiskAssessment | None = None


class MultiAgentOrchestrator:
    """Runs all 7 specialized Indian-market AI agents independently and synthesizes a final decision."""

    def __init__(self, market_engine: IndianMarketDataEngine | None = None) -> None:
        self.engine = market_engine or IndianMarketDataEngine()
        self.risk_manager = RiskManager()
        self.settings = get_settings()

    def _run_market_research_agent(
        self, quote: MarketQuote, tech: TechnicalReport
    ) -> tuple[AgentFinding, str]:
        indices = self.engine.get_market_indices(include_sectors=True)
        benchmarks = indices.get("benchmarks", [])
        sectors = indices.get("sectors", [])

        nifty = next((b for b in benchmarks if b.symbol == "^NSEI"), None)
        bank_nifty = next((b for b in benchmarks if b.symbol == "^NSEBANK"), None)
        sensex = next((b for b in benchmarks if b.symbol == "^BSESN"), None)

        matching_sector = next(
            (s for s in sectors if quote.sector.split("&")[0].strip().upper() in s.name.upper()),
            None,
        )

        supp: list[str] = []
        opp: list[str] = []
        score = 50.0

        if nifty and nifty.change_pct is not None:
            if nifty.change_pct >= 0.2:
                score += 10
                supp.append(f"NIFTY 50 positive ({nifty.change_pct:+.2f}% at {nifty.last_price}).")
            elif nifty.change_pct <= -0.5:
                score -= 10
                opp.append(f"NIFTY 50 under pressure ({nifty.change_pct:+.2f}%).")
            else:
                supp.append(f"NIFTY 50 steady ({nifty.change_pct:+.2f}% at {nifty.last_price}).")

        if matching_sector and matching_sector.change_pct is not None:
            if matching_sector.change_pct > 0:
                score += 8
                supp.append(f"Sector index {matching_sector.name} supportive ({matching_sector.change_pct:+.2f}%).")
            else:
                score -= 6
                opp.append(f"Sector index {matching_sector.name} lagging ({matching_sector.change_pct:+.2f}%).")

        if tech.unusual_volume:
            if (quote.change_pct or 0) >= 0:
                score += 8
                supp.append(f"Unusual buying volume ({tech.volume_ratio_20d}x 20D avg) detected.")
            else:
                score -= 8
                opp.append(f"Unusual selling volume ({tech.volume_ratio_20d}x 20D avg) detected.")

        score = round(max(0.0, min(100.0, score)), 1)
        stance = "BULLISH" if score >= 58 else ("BEARISH" if score <= 42 else "NEUTRAL")
        trend = "Bullish" if stance == "BULLISH" else ("Bearish" if stance == "BEARISH" else "Sideways / Selective")

        finding = AgentFinding(
            agent_name="Agent 1: Market Research Agent",
            stance=stance,
            confidence=score,
            summary=(
                f"NIFTY 50: {nifty.last_price if nifty else 'N/A'} ({nifty.change_pct if nifty else 'N/A'}%), "
                f"BANK NIFTY: {bank_nifty.last_price if bank_nifty else 'N/A'}, "
                f"SENSEX: {sensex.last_price if sensex else 'N/A'}. Sector & volume stance: {stance}."
            ),
            supporting_points=supp,
            opposing_points=opp,
            metrics={
                "nifty_50": nifty.last_price if nifty else None,
                "nifty_chg_pct": nifty.change_pct if nifty else None,
                "bank_nifty": bank_nifty.last_price if bank_nifty else None,
                "sensex": sensex.last_price if sensex else None,
                "volume_ratio_20d": tech.volume_ratio_20d,
            },
        )
        return finding, trend

    def _optional_llm_narrative(self, prompt_context: dict[str, Any]) -> dict[str, str] | None:
        """Optionally refine beginner/pro explanation via Gemini API if GEMINI_API_KEY is configured."""
        if not self.settings.gemini_api_key:
            return None
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{self.settings.llm_model}:generateContent?key={self.settings.gemini_api_key}"
        )
        prompt = (
            "You are an Indian Stock Market Research Educator advising a complete beginner with ₹1,000 capital. "
            "Based ONLY on these verified JSON numbers (never invent prices or metrics), write two short fields in JSON "
            '{"professional_analysis": "...", "simple_explanation": "..."} '
            "where simple_explanation uses friendly English + easy Hinglish.\n"
            f"DATA:\n{json.dumps(prompt_context, default=str)[:3500]}"
        )
        try:
            with httpx.Client(timeout=8.0) as client:
                r = client.post(url, json={"contents": [{"parts": [{"text": prompt}]}]})
                if r.status_code == 200:
                    text = r.json()["candidates"][0]["content"]["parts"][0]["text"]
                    text = text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
                    parsed = json.loads(text)
                    if "professional_analysis" in parsed and "simple_explanation" in parsed:
                        return parsed
        except Exception as exc:
            logger.debug("Optional LLM refinement skipped: %s", exc)
        return None

    def analyze_stock(
        self,
        raw_symbol: str,
        total_capital: float = 1000.0,
        available_cash: float = 1000.0,
        current_invested_value: float = 0.0,
        current_holdings_count: int = 0,
        already_held_symbol: bool = False,
        daily_realised_loss: float = 0.0,
        kill_switch_active: bool = False,
        include_news_rss: bool = True,
        persist_reports: bool = False,
    ) -> FinalTradeRecommendation:
        quote = self.engine.get_quote(raw_symbol)
        now_ist = datetime.now(IST).isoformat(timespec="seconds")

        # Fail safely if data unavailable
        if quote.data_quality == DataQuality.UNAVAILABLE or quote.last_price is None:
            return FinalTradeRecommendation(
                stock_name=quote.company_name,
                symbol=quote.symbol,
                exchange=quote.exchange,
                signal="WAIT",
                candidate_status="WAIT_NO_SIGNAL",
                is_actionable=False,
                professional_analysis=(
                    f"Verified market data for {quote.symbol} is currently UNAVAILABLE "
                    f"({quote.stale_reason or 'provider returned empty dataset'}). "
                    "Per strict safety controls, no BUY/SELL signal is generated."
                ),
                simple_explanation=(
                    f"{quote.symbol} ka verified price abhi available nahi hai. "
                    "Jab tak sahi data nahi milta, AI koi trade suggest nahi karega — WAIT karein."
                ),
                main_risks=["Market data unavailable or symbol invalid."],
                data_source=quote.source,
                data_quality=quote.data_quality.value,
                data_timestamp_ist=quote.data_timestamp_ist or now_ist,
            )

        df_hist, _, _, _ = self.engine.get_ohlcv(quote.symbol, period="1y", interval="1d")
        tech = analyze_technicals(quote.symbol, df_hist)
        fund_snap = self.engine.get_fundamentals(quote.symbol)
        fund = analyze_fundamentals(fund_snap)
        news_items = self.engine.get_news(quote.symbol, limit=6)
        news = analyze_news_sentiment(quote.symbol, quote.company_name, yf_news=news_items, include_rss=include_news_rss)
        quant = evaluate_quant_research(quote.symbol, df_hist)

        # Agent 1
        market_finding, market_trend = self._run_market_research_agent(quote, tech)

        # Agent 2
        tech_finding = AgentFinding(
            agent_name="Agent 2: Technical Analysis Agent",
            stance=tech.stance,
            confidence=tech.score,
            summary=(
                f"Trend: {tech.trend_label} | RSI(14): {tech.rsi_14} | MACD Hist: {tech.macd_hist} | "
                f"ATR: ₹{tech.atr_14} ({tech.atr_pct}%). Supports: {tech.support_levels}, Resistances: {tech.resistance_levels}."
            ),
            supporting_points=tech.bullish_factors + tech.candlestick_patterns,
            opposing_points=tech.bearish_factors,
            metrics={
                "rsi_14": tech.rsi_14,
                "macd_hist": tech.macd_hist,
                "ema_20": tech.ema_20,
                "ema_50": tech.ema_50,
                "atr_14": tech.atr_14,
                "vwap_20d": tech.vwap_20d,
            },
        )

        # Agent 3
        fund_stance = "BULLISH" if fund.stance == "STRONG" else ("BEARISH" if fund.stance == "WEAK" else "NEUTRAL")
        fund_finding = AgentFinding(
            agent_name="Agent 3: Fundamental Analysis Agent",
            stance=fund_stance,
            confidence=fund.score,
            summary=fund.summary,
            supporting_points=fund.strengths,
            opposing_points=fund.concerns,
            metrics={
                "pe": fund_snap.pe_ratio,
                "pb": fund_snap.pb_ratio,
                "roe_pct": fund_snap.roe_pct,
                "debt_to_equity": fund_snap.debt_to_equity,
                "completeness_pct": fund.data_completeness_pct,
            },
        )

        # Agent 4
        news_stance = "BULLISH" if news.stance == "POSITIVE" else ("BEARISH" if news.stance == "NEGATIVE" else "NEUTRAL")
        news_finding = AgentFinding(
            agent_name="Agent 4: News & Sentiment Agent",
            stance=news_stance,
            confidence=news.score,
            summary=news.summary,
            supporting_points=[h.title for h in news.headlines if h.sentiment == "POSITIVE"][:3],
            opposing_points=[h.title for h in news.headlines if h.sentiment == "NEGATIVE"][:3],
            metrics={"article_count": news.article_count, "events": news.detected_events},
        )

        # Agent 5
        quant_stance = "BULLISH" if quant.stance == "FAVORABLE" else ("BEARISH" if quant.stance == "HIGH_RISK" else "NEUTRAL")
        quant_finding = AgentFinding(
            agent_name="Agent 5: Quantitative Research Agent",
            stance=quant_stance,
            confidence=quant.score,
            summary=quant.summary,
            supporting_points=[f"Best OOS strategy: {quant.best_strategy}", f"Sharpe estimate: {quant.sharpe_estimate}"],
            opposing_points=(
                ["Out-of-sample overfitting warning detected across backtest splits."]
                if quant.overfitting_detected
                else []
            ),
            metrics={
                "ann_vol_pct": quant.annualized_volatility_pct,
                "sharpe": quant.sharpe_estimate,
                "max_dd_pct": quant.historical_max_drawdown_pct,
                "overfit": quant.overfitting_detected,
            },
        )

        # Agent 6: Risk Management (Veto Power!)
        risk = self.risk_manager.evaluate_buy_trade(
            quote=quote,
            stop_loss=tech.suggested_stop_loss,
            target_1=tech.suggested_target_1,
            total_capital=total_capital,
            available_cash=available_cash,
            current_invested_value=current_invested_value,
            current_holdings_count=current_holdings_count,
            already_held_symbol=already_held_symbol,
            annualized_volatility_pct=quant.annualized_volatility_pct or 25.0,
            daily_realised_loss=daily_realised_loss,
            kill_switch_active=kill_switch_active,
        )
        risk_finding = AgentFinding(
            agent_name="Agent 6: Risk Management Agent",
            stance="APPROVED" if risk.approved else "REJECTED",
            confidence=85.0 if risk.approved else 95.0,
            summary=(
                f"Risk check {risk.decision}: Qty {risk.suggested_quantity} shares "
                f"(₹{risk.estimated_investment_inr:.2f}), max planned loss ₹{risk.max_planned_loss_inr:.2f}, "
                f"R:R 1:{risk.risk_reward_ratio or 0:.2f}."
                if risk.approved
                else f"VETOED ({risk.decision}): {'; '.join(risk.rejection_reasons)}"
            ),
            supporting_points=risk.checks_passed,
            opposing_points=risk.rejection_reasons + risk.warnings,
            metrics={
                "qty": risk.suggested_quantity,
                "investment_inr": risk.estimated_investment_inr,
                "roundtrip_charges_inr": risk.estimated_roundtrip_charges_inr,
                "max_loss_inr": risk.max_planned_loss_inr,
            },
        )

        # Agent 7: Final Decision Agent (Independent weighted synthesis; Risk veto cannot be overridden)
        weighted_score = round(
            0.15 * market_finding.confidence
            + 0.30 * tech.score
            + 0.25 * fund.score
            + 0.10 * news.score
            + 0.20 * quant.score,
            1,
        )

        all_agents = [market_finding, tech_finding, fund_finding, news_finding, quant_finding, risk_finding]
        supporting: list[str] = []
        opposing: list[str] = []
        for ag in all_agents:
            supporting.extend(ag.supporting_points[:2])
            opposing.extend(ag.opposing_points[:2])

        price = float(quote.last_price)
        entry_low = round(price * 0.992, 2)
        entry_high = round(price * 1.005, 2)

        # Determine final signal respecting strict safety & budget rules
        if quote.is_stale:
            signal = "WAIT"
            cand_status = "WAIT_NO_SIGNAL"
            actionable = False
        elif already_held_symbol and weighted_score <= 42:
            signal = "SELL"
            cand_status = "ACTIONABLE_SIGNAL"
            actionable = True
        elif already_held_symbol and weighted_score > 42:
            signal = "HOLD"
            cand_status = "ACTIONABLE_SIGNAL"
            actionable = False
        elif weighted_score >= 60.0 and tech.stance != "BEARISH" and fund.stance != "WEAK":
            if risk.approved:
                signal = "BUY"
                cand_status = "ACTIONABLE_SIGNAL"
                actionable = True
            else:
                # Research candidate might look good technically/fundamentally, but Risk Veto blocks action!
                signal = "WAIT"
                cand_status = "REJECTED_BY_RISK" if "exceeds" in " ".join(risk.rejection_reasons) else "RESEARCH_CANDIDATE_ONLY"
                actionable = False
        else:
            signal = "WAIT"
            cand_status = "RESEARCH_CANDIDATE_ONLY" if weighted_score >= 55 else "WAIT_NO_SIGNAL"
            actionable = False

        session = self.engine.get_session_status()
        if actionable and not session.is_market_open:
            # Market closed: clearly mark as research/next-session plan rather than pretending live fill
            supporting.insert(0, f"Market currently closed ({session.session_label}); plan valid for next session {session.next_open_ist}.")

        # Build Professional & Beginner Explanations
        pro_text = (
            f"[{cand_status}] {quote.company_name} ({quote.symbol}, {quote.exchange}) scored {weighted_score}/100 across "
            f"5 research agents. Technicals are {tech.stance} ({tech.score}/100, RSI {tech.rsi_14}, {tech.trend_label}); "
            f"Fundamentals are {fund.stance} ({fund.score}/100, P/E {fund_snap.pe_ratio}, ROE {fund_snap.roe_pct}%); "
            f"News sentiment is {news.stance} ({news.article_count} articles); Quant OOS best strategy is '{quant.best_strategy}' "
            f"(Ann. Vol {quant.annualized_volatility_pct}%). Risk Management decision: {risk.decision}."
        )

        if signal == "BUY":
            simple_text = (
                f"AI ne {quote.company_name} ({quote.symbol}) ko ₹{price:.2f} par strong paaya (Score: {weighted_score}/100). "
                f"Aapke ₹{available_cash:.0f} budget ke hisaab se aap {risk.suggested_quantity} poora share (~₹{risk.estimated_investment_inr:.2f}) "
                f"consider kar sakte hain. Stop-loss ₹{tech.suggested_stop_loss} par rakhein taaki maximum planned nuksan "
                f"~₹{risk.max_planned_loss_inr:.2f} se zyada na ho, aur Target 1 ₹{tech.suggested_target_1} hai."
            )
        elif cand_status == "REJECTED_BY_RISK":
            simple_text = (
                f"{quote.company_name} ka analysis {weighted_score}/100 hai, lekin Risk Management Agent ne is trade ko "
                f"abhi REJECT kar diya kyunki: {'; '.join(risk.rejection_reasons)}. "
                "Apne capital aur risk rules ko todna sahi nahi hai — isliye abhi WAIT karein."
            )
        else:
            simple_text = (
                f"Abhi {quote.company_name} ({quote.symbol}) par {signal} ki salah hai (Score: {weighted_score}/100). "
                "Har din trade lena zaroori nahi hota. Jab tak technical trend, fundamental quality aur risk/reward "
                "sab ek saath strong signal na dein, apna ₹1,000 cash safe rakhein aur WAIT karein."
            )

        llm_override = self._optional_llm_narrative(
            {
                "symbol": quote.symbol,
                "signal": signal,
                "price": price,
                "score": weighted_score,
                "risk_decision": risk.decision,
                "risk_rejections": risk.rejection_reasons,
                "qty": risk.suggested_quantity,
                "stop_loss": tech.suggested_stop_loss,
                "target_1": tech.suggested_target_1,
            }
        )
        if llm_override:
            pro_text = llm_override["professional_analysis"]
            simple_text = llm_override["simple_explanation"]

        main_risks = list(risk.rejection_reasons + risk.warnings + tech.bearish_factors[:2] + fund.concerns[:2])
        if not main_risks:
            main_risks = ["Market-wide volatility or overnight gap risk can exceed planned stop-loss."]

        rec = FinalTradeRecommendation(
            stock_name=quote.company_name,
            symbol=quote.symbol,
            exchange=quote.exchange,
            signal=signal,
            candidate_status=cand_status,
            is_actionable=actionable,
            current_price=price,
            suggested_entry_low=entry_low,
            suggested_entry_high=entry_high,
            stop_loss=tech.suggested_stop_loss,
            target_1=tech.suggested_target_1,
            target_2=tech.suggested_target_2,
            suggested_quantity=risk.suggested_quantity,
            estimated_investment_inr=risk.estimated_investment_inr,
            estimated_charges_inr=risk.estimated_roundtrip_charges_inr,
            max_planned_loss_inr=risk.max_planned_loss_inr,
            potential_profit_inr=risk.potential_profit_t1_inr,
            risk_reward_ratio=risk.risk_reward_ratio,
            confidence_score=weighted_score,
            market_trend=market_trend,
            supporting_factors=supporting[:6],
            opposing_factors=opposing[:6],
            professional_analysis=pro_text,
            simple_explanation=simple_text,
            main_risks=main_risks[:5],
            data_source=quote.source,
            data_quality=quote.data_quality.value,
            data_timestamp_ist=quote.data_timestamp_ist or now_ist,
            agent_reports=all_agents,
            technical_report=tech,
            fundamental_report=fund,
            news_report=news,
            quant_report=quant,
            risk_assessment=risk,
        )

        if persist_reports:
            self._persist_recommendation(rec)

        return rec

    def _persist_recommendation(self, rec: FinalTradeRecommendation) -> None:
        try:
            with SessionLocal() as db:
                db.add(
                    RecommendationRecord(
                        symbol=rec.symbol,
                        exchange=rec.exchange,
                        signal=rec.signal,
                        current_price=rec.current_price or 0.0,
                        suggested_entry_low=rec.suggested_entry_low,
                        suggested_entry_high=rec.suggested_entry_high,
                        stop_loss=rec.stop_loss,
                        target_1=rec.target_1,
                        target_2=rec.target_2,
                        suggested_quantity=rec.suggested_quantity,
                        estimated_investment=rec.estimated_investment_inr,
                        risk_reward=rec.risk_reward_ratio,
                        confidence=rec.confidence_score,
                        is_actionable=rec.is_actionable,
                        payload_json=rec.model_dump_json(),
                        data_timestamp=rec.data_timestamp_ist,
                    )
                )
                for ag in rec.agent_reports:
                    db.add(
                        AgentReportRecord(
                            symbol=rec.symbol,
                            agent_name=ag.agent_name,
                            stance=ag.stance,
                            confidence=ag.confidence,
                            summary=ag.summary,
                            report_json=ag.model_dump_json(),
                        )
                    )
                db.commit()
        except Exception as exc:
            logger.warning("Failed persisting recommendation for %s: %s", rec.symbol, exc)
