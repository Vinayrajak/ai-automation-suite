"""Continuous Sell & Exit Monitoring System for held Indian equities."""

from __future__ import annotations

from datetime import datetime
from pydantic import BaseModel, Field

from trading.config import IST
from trading.database import HoldingRecord, NotificationRecord, SessionLocal
from trading.market_data import DataQuality, IndianMarketDataEngine
from trading.news_analysis import analyze_news_sentiment
from trading.technical_analysis import analyze_technicals


class ExitAlert(BaseModel):
    trade_category: str = "EQUITY_DELIVERY"
    symbol: str
    company_name: str
    quantity: int
    buy_price: float
    current_price: float | None
    unrealised_pnl: float | None
    unrealised_pnl_pct: float | None
    stop_loss: float | None
    target_1: float | None
    target_2: float | None
    action_recommendation: str  # SELL | PARTIAL SELL | HOLD | REVISE STOP-LOSS | WAIT
    triggered_rules: list[str] = Field(default_factory=list)
    why_explain_pro: str
    why_explain_simple: str
    stop_loss_disclaimer: str = (
        "Important: Stop-loss levels are monitoring alerts. In gap-down openings or low liquidity, "
        "actual exit price is not guaranteed to match the exact stop-loss price."
    )
    data_timestamp_ist: str


class ExitMonitor:
    """Monitors open holdings against stop-loss, targets, trend weakening, and negative news."""

    def __init__(self, market_engine: IndianMarketDataEngine | None = None) -> None:
        self.engine = market_engine or IndianMarketDataEngine()

    def check_holdings(
        self, mode: str = "paper", include_news: bool = True, create_notifications: bool = False
    ) -> list[ExitAlert]:
        now_ist = datetime.now(IST).isoformat(timespec="seconds")
        with SessionLocal() as db:
            holdings = db.query(HoldingRecord).filter(HoldingRecord.mode == mode).all()

        alerts: list[ExitAlert] = []
        for h in holdings:
            quote = self.engine.get_quote(h.symbol)
            if quote.data_quality == DataQuality.UNAVAILABLE or quote.last_price is None:
                alerts.append(
                    ExitAlert(
                        symbol=h.symbol,
                        company_name=h.company_name,
                        quantity=h.quantity,
                        buy_price=h.avg_buy_price,
                        current_price=None,
                        unrealised_pnl=None,
                        unrealised_pnl_pct=None,
                        stop_loss=h.stop_loss,
                        target_1=h.target_1,
                        target_2=h.target_2,
                        action_recommendation="WAIT",
                        triggered_rules=["Market data currently unavailable — cannot evaluate live exit."],
                        why_explain_pro="Live/EOD quote unavailable; preserving position until verified data resumes.",
                        why_explain_simple=f"{h.symbol} ka current price abhi available nahi hai. Bina sahi rate ke exit decision na lein.",
                        data_timestamp_ist=now_ist,
                    )
                )
                continue

            cur = float(quote.last_price)
            pnl = round((cur - h.avg_buy_price) * h.quantity, 2)
            pnl_pct = round(((cur - h.avg_buy_price) / h.avg_buy_price) * 100.0, 2)

            df_hist, _, _, _ = self.engine.get_ohlcv(h.symbol, period="6mo", interval="1d")
            tech = analyze_technicals(h.symbol, df_hist)

            news_alert = False
            neg_headlines: list[str] = []
            if include_news:
                news_items = self.engine.get_news(h.symbol, limit=5)
                news_rep = analyze_news_sentiment(h.symbol, h.company_name, yf_news=news_items, include_rss=False)
                news_alert = news_rep.event_impact_alert or news_rep.stance == "NEGATIVE"
                neg_headlines = [x.title for x in news_rep.headlines if x.sentiment == "NEGATIVE"]

            triggers: list[str] = []
            action = "HOLD"
            t_cat = getattr(h, "trade_category", "EQUITY_DELIVERY") or "EQUITY_DELIVERY"

            # Mandatory intraday same-day square-off check (15:10+ IST)
            now_dt = datetime.now(IST)
            if t_cat == "EQUITY_INTRADAY":
                if self.engine.get_session_status().is_market_open and (
                    now_dt.hour > 15 or (now_dt.hour == 15 and now_dt.minute >= 10)
                ):
                    triggers.append(
                        "MANDATORY INTRADAY SQUARE-OFF (15:10+ IST): Close intraday position before 15:15 IST exchange/broker square-off."
                    )
                    action = "SELL"
                elif h.opened_at and h.opened_at.astimezone(IST).date() < now_dt.date():
                    triggers.append("INTRADAY CARRYOVER ALERT: Intraday trade should be closed within the same session.")
                    action = "SELL"

            # 1 & 2 & 3: Stop-loss and Targets
            if h.stop_loss is not None and cur <= h.stop_loss:
                triggers.append(f"STOP-LOSS HIT/BREACHED: Price ₹{cur:.2f} <= Stop-Loss ₹{h.stop_loss:.2f}.")
                action = "SELL"
            elif h.stop_loss is not None and cur <= h.stop_loss * 1.015:
                triggers.append(f"APPROACHING STOP-LOSS: Price ₹{cur:.2f} is within 1.5% of Stop-Loss ₹{h.stop_loss:.2f}.")
                action = "WAIT"

            if h.target_2 is not None and cur >= h.target_2:
                triggers.append(f"FINAL TARGET (T2) REACHED: Price ₹{cur:.2f} >= Target 2 ₹{h.target_2:.2f}.")
                action = "SELL"
            elif h.target_1 is not None and cur >= h.target_1:
                triggers.append(f"FIRST TARGET (T1) REACHED: Price ₹{cur:.2f} >= Target 1 ₹{h.target_1:.2f}.")
                if action != "SELL":
                    action = "PARTIAL SELL" if h.quantity >= 2 else "REVISE STOP-LOSS"

            # 4 & 6: Technical weakening / thesis invalidation
            if tech.stance == "BEARISH" or tech.trend_label == "DOWNTREND":
                triggers.append(
                    f"TECHNICAL TREND WEAKENED: Technical score {tech.score}/100 ({tech.trend_label}, RSI {tech.rsi_14})."
                )
                if action == "HOLD" and pnl_pct < 0:
                    action = "SELL"
                elif action == "HOLD":
                    action = "REVISE STOP-LOSS"

            # 5: Negative news
            if news_alert and neg_headlines:
                triggers.append(f"NEGATIVE NEWS ALERT: {neg_headlines[0]}")
                if action == "HOLD":
                    action = "REVISE STOP-LOSS"

            if not triggers:
                triggers.append("Position healthy within stop-loss and target range; trend intact.")

            why_pro = (
                f"Holding {h.quantity} {h.symbol} @ avg ₹{h.avg_buy_price:.2f}, current ₹{cur:.2f} "
                f"(P&L ₹{pnl:+.2f} / {pnl_pct:+.2f}%). Technical score {tech.score}/100 ({tech.stance}). "
                f"Recommendation: {action}. Triggers: {' | '.join(triggers)}"
            )

            if action == "SELL":
                why_simple = (
                    f"{h.symbol} par {action} consider karein: {triggers[0]} "
                    "Apni capital bachane ya target profit lock karne ke liye exit lena samajhdari hogi. "
                    "(System khud order place nahi karega — aapki approval zaroori hai.)"
                )
            elif action in ("PARTIAL SELL", "REVISE STOP-LOSS"):
                why_simple = (
                    f"Badhiya! {h.symbol} profit/key zone mein hai ({pnl_pct:+.2f}%). "
                    f"Aap partial profit book kar sakte hain ya apna stop-loss cost price (₹{h.avg_buy_price:.2f}) ke paas "
                    "revise kar sakte hain taaki trade risk-free rahe."
                )
            else:
                why_simple = (
                    f"{h.symbol} abhi aapke stop-loss (₹{h.stop_loss}) aur target (₹{h.target_1}) ke beech safe chal raha hai. "
                    "Abhi HOLD rakhein."
                )

            alert = ExitAlert(
                trade_category=t_cat,
                symbol=h.symbol,
                company_name=h.company_name,
                quantity=h.quantity,
                buy_price=h.avg_buy_price,
                current_price=cur,
                unrealised_pnl=pnl,
                unrealised_pnl_pct=pnl_pct,
                stop_loss=h.stop_loss,
                target_1=h.target_1,
                target_2=h.target_2,
                action_recommendation=action,
                triggered_rules=triggers,
                why_explain_pro=why_pro,
                why_explain_simple=why_simple,
                data_timestamp_ist=quote.data_timestamp_ist or now_ist,
            )
            alerts.append(alert)

            if create_notifications and action in ("SELL", "PARTIAL SELL", "REVISE STOP-LOSS"):
                with SessionLocal() as db:
                    db.add(
                        NotificationRecord(
                            category="STOP_LOSS" if "STOP-LOSS" in triggers[0] else ("TARGET" if "TARGET" in triggers[0] else "SELL"),
                            severity="CRITICAL" if action == "SELL" else "WARNING",
                            symbol=h.symbol,
                            title=f"Exit Alert ({action}): {h.symbol}",
                            message=why_simple,
                        )
                    )
                    db.commit()

        return alerts
