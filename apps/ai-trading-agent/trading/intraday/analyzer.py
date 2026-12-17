"""Cash-funded NSE Equity Intraday engine using 5m, 15m, and 60m charts with session VWAP."""

from __future__ import annotations

import math
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, time
from typing import Any

import numpy as np
import pandas as pd
from pydantic import BaseModel, Field
from ta.momentum import RSIIndicator
from ta.trend import EMAIndicator, MACD
from ta.volatility import AverageTrueRange

from trading.config import IST, get_settings
from trading.market_data import DataQuality, IndianMarketDataEngine, normalize_indian_symbol
from trading.market_data.universe import UNIVERSE_BY_SYMBOL
from trading.risk_management import calculate_intraday_charges


class TimeframeSnapshot(BaseModel):
    interval: str
    last_close: float
    vwap: float | None = None
    rsi_14: float | None = None
    ema_9: float | None = None
    ema_20: float | None = None
    macd_hist: float | None = None
    atr_14: float | None = None
    volume_ratio: float | None = None
    stance: str  # BULLISH | BEARISH | NEUTRAL


class IntradayOpportunity(BaseModel):
    trading_category: str  # EQUITY INTRADAY BUY | EQUITY INTRADAY SELL | NO TRADE
    symbol: str
    company_name: str
    exchange: str
    order_type_recommended: str = "LIMIT (CNC/Cash Intraday — No Leverage)"
    square_off_rule: str = "Mandatory same-day exit before 15:15 IST"
    is_actionable: bool
    current_price: float | None = None
    entry_price: float | None = None
    entry_range: str = "N/A"
    stop_loss: float | None = None
    target_1: float | None = None
    target_2: float | None = None
    suggested_quantity: int = 0
    investment_required_inr: float = 0.0
    estimated_charges_inr: float = 0.0
    max_loss_inr: float = 0.0
    potential_profit_inr: float = 0.0
    risk_reward_ratio: float | None = None
    confidence_score: float = 0.0
    timeframes: list[TimeframeSnapshot] = Field(default_factory=list)
    supporting_factors: list[str] = Field(default_factory=list)
    risks_and_rejections: list[str] = Field(default_factory=list)
    professional_analysis: str
    simple_explanation: str
    data_source: str
    data_quality: str
    data_timestamp_ist: str


def _compute_session_vwap(df: pd.DataFrame) -> float | None:
    if df is None or df.empty or "Volume" not in df:
        return None
    last_day = df.index[-1].date()
    day_df = df[df.index.date == last_day]
    if day_df.empty or day_df["Volume"].sum() <= 0:
        day_df = df.tail(20)
    vol = day_df["Volume"].astype(float)
    if vol.sum() <= 0:
        return round(float(day_df["Close"].iloc[-1]), 2)
    tp = (day_df["High"].astype(float) + day_df["Low"].astype(float) + day_df["Close"].astype(float)) / 3.0
    return round(float((tp * vol).sum() / vol.sum()), 2)


def _analyze_tf(df: pd.DataFrame, interval: str) -> TimeframeSnapshot | None:
    if df is None or df.empty or len(df) < 28:
        return None
    close = df["Close"].astype(float)
    high = df["High"].astype(float)
    low = df["Low"].astype(float)
    vol = df["Volume"].astype(float) if "Volume" in df else pd.Series(0.0, index=df.index)

    lc = float(close.iloc[-1])
    vwap = _compute_session_vwap(df)
    rsi = float(RSIIndicator(close=close, window=14).rsi().iloc[-1])
    ema9 = float(EMAIndicator(close=close, window=9).ema_indicator().iloc[-1])
    ema20 = float(EMAIndicator(close=close, window=20).ema_indicator().iloc[-1])
    macd_hist = float(MACD(close=close, window_slow=26, window_fast=12, window_sign=9).macd_diff().iloc[-1])
    atr = float(AverageTrueRange(high=high, low=low, close=close, window=14).average_true_range().iloc[-1])

    avg_v = float(vol.tail(20).mean()) if len(vol) >= 20 else float(vol.mean())
    vol_ratio = round(float(vol.iloc[-1]) / avg_v, 2) if avg_v > 0 else None

    score = 0
    if vwap and lc > vwap:
        score += 1
    elif vwap and lc < vwap:
        score -= 1
    if ema9 > ema20 and lc > ema9:
        score += 1
    elif ema9 < ema20 and lc < ema9:
        score -= 1
    if macd_hist > 0:
        score += 1
    elif macd_hist < 0:
        score -= 1
    if 48 <= rsi <= 68:
        score += 1
    elif rsi < 40 or rsi > 75:
        score -= 1

    stance = "BULLISH" if score >= 2 else ("BEARISH" if score <= -2 else "NEUTRAL")
    return TimeframeSnapshot(
        interval=interval,
        last_close=round(lc, 2),
        vwap=vwap,
        rsi_14=round(rsi, 1) if np.isfinite(rsi) else None,
        ema_9=round(ema9, 2) if np.isfinite(ema9) else None,
        ema_20=round(ema20, 2) if np.isfinite(ema20) else None,
        macd_hist=round(macd_hist, 3) if np.isfinite(macd_hist) else None,
        atr_14=round(atr, 2) if np.isfinite(atr) else None,
        volume_ratio=vol_ratio,
        stance=stance,
    )


def analyze_intraday_stock(
    raw_symbol: str,
    market_engine: IndianMarketDataEngine | None = None,
    available_cash: float = 1000.0,
    total_capital: float = 1000.0,
    held_intraday_qty: int = 0,
    kill_switch_active: bool = False,
) -> IntradayOpportunity:
    """Analyze 5m, 15m, and 60m NSE charts for cash-funded intraday opportunities."""
    engine = market_engine or IndianMarketDataEngine()
    settings = get_settings()
    sym, clean_ticker, exchange = normalize_indian_symbol(raw_symbol)
    meta = UNIVERSE_BY_SYMBOL.get(sym)
    company = meta.company_name if meta else clean_ticker
    now_ist = datetime.now(IST)
    session = engine.get_session_status()

    quote = engine.get_quote(sym)
    if quote.data_quality == DataQuality.UNAVAILABLE or quote.last_price is None:
        return IntradayOpportunity(
            trading_category="NO TRADE",
            symbol=sym,
            company_name=company,
            exchange=exchange,
            is_actionable=False,
            risk_and_rejections=["Market data unavailable — never generate intraday signals without verified data."],
            professional_analysis=f"Intraday data unavailable for {sym}.",
            simple_explanation=f"{sym} ka verified intraday price abhi available nahi hai, isliye NO TRADE.",
            data_source=quote.source,
            data_quality=quote.data_quality.value,
            data_timestamp_ist=quote.data_timestamp_ist or now_ist.isoformat(timespec="seconds"),
        )

    df5, q5, ts5, _ = engine.get_ohlcv(sym, period="5d", interval="5m")
    df15, _, ts15, _ = engine.get_ohlcv(sym, period="5d", interval="15m")
    df60, _, ts60, _ = engine.get_ohlcv(sym, period="1mo", interval="60m")

    tfs = [x for x in (_analyze_tf(df5, "5m"), _analyze_tf(df15, "15m"), _analyze_tf(df60, "60m")) if x is not None]
    if not tfs:
        return IntradayOpportunity(
            trading_category="NO TRADE",
            symbol=sym,
            company_name=company,
            exchange=exchange,
            is_actionable=False,
            current_price=quote.last_price,
            risk_and_rejections=["Insufficient 5m/15m/60m intraday bars returned by provider."],
            professional_analysis=f"Insufficient intraday bars for {sym}.",
            simple_explanation=f"{sym} ke 5m/15m/60m intraday charts abhi complete nahi mile.",
            data_source=quote.source,
            data_quality=quote.data_quality.value,
            data_timestamp_ist=quote.data_timestamp_ist or now_ist.isoformat(timespec="seconds"),
        )

    price = tfs[0].last_close or float(quote.last_price)
    atr_base = next((t.atr_14 for t in tfs if t.interval == "15m" and t.atr_14), None) or (price * 0.008)
    vwap_ref = next((t.vwap for t in tfs if t.interval == "5m" and t.vwap), None) or price

    bullish_tfs = sum(1 for t in tfs if t.stance == "BULLISH")
    bearish_tfs = sum(1 for t in tfs if t.stance == "BEARISH")

    supporting: list[str] = []
    rejections: list[str] = []

    if kill_switch_active or settings.global_kill_switch:
        rejections.append("Global trading kill switch is ACTIVE.")
    if quote.is_stale:
        rejections.append(f"Market data is stale ({quote.stale_reason}).")
    if session.is_market_open and now_ist.time() >= time(14, 45):
        rejections.append("Past 14:45 IST intraday entry cutoff — too close to 15:15 IST square-off.")
    if price < settings.min_share_price_inr:
        rejections.append(f"Share price ₹{price:.2f} below ₹{settings.min_share_price_inr:.0f} penny-stock floor.")
    if (quote.avg_volume_20d or 0) < settings.min_avg_daily_volume:
        rejections.append("Daily liquidity below 100,000 shares/day.")

    for t in tfs:
        if t.stance == "BULLISH":
            supporting.append(f"[{t.interval}] Bullish: Price ₹{t.last_close} > VWAP ₹{t.vwap}, RSI {t.rsi_14}, MACD+.")
        elif t.stance == "BEARISH":
            rejections.append(f"[{t.interval}] Bearish: Price ₹{t.last_close} < VWAP ₹{t.vwap}, RSI {t.rsi_14}.")

    # Check if user holds an eligible intraday position and trend turned bearish -> EQUITY INTRADAY SELL
    if held_intraday_qty > 0 and bearish_tfs >= 2:
        sl = round(price + 1.5 * atr_base, 2)
        t1 = round(price - 2.2 * atr_base, 2)
        ch = round(calculate_intraday_charges("SELL", price * held_intraday_qty, exchange).total_charges, 2)
        return IntradayOpportunity(
            trading_category="EQUITY INTRADAY SELL",
            symbol=sym,
            company_name=company,
            exchange=exchange,
            is_actionable=not quote.is_stale,
            current_price=price,
            entry_price=price,
            entry_range=f"₹{price*0.998:.2f} – ₹{price*1.001:.2f}",
            stop_loss=sl,
            target_1=t1,
            suggested_quantity=held_intraday_qty,
            investment_required_inr=round(price * held_intraday_qty, 2),
            estimated_charges_inr=ch,
            confidence_score=72.0,
            timeframes=tfs,
            supporting_factors=supporting,
            risks_and_rejections=rejections,
            professional_analysis=f"Intraday exit signal for held {held_intraday_qty} {sym}: {bearish_tfs}/3 timeframes bearish below VWAP.",
            simple_explanation=f"Aapke paas {sym} ka intraday position hai aur 5m/15m trend kamzor ho gaya hai — aaj 15:15 IST se pehle SELL exit consider karein.",
            data_source=quote.source,
            data_quality=quote.data_quality.value,
            data_timestamp_ist=ts5 or quote.data_timestamp_ist or now_ist.isoformat(timespec="seconds"),
        )

    # Intraday BUY setup (cash-funded, NO leverage, whole shares only)
    stop_loss = round(max(price - max(1.6 * atr_base, price * 0.009), vwap_ref * 0.992), 2)
    risk_per_share = max(price - stop_loss, price * 0.008)
    target_1 = round(price + 1.8 * risk_per_share, 2)
    target_2 = round(price + 2.8 * risk_per_share, 2)
    rr = round((target_1 - price) / risk_per_share, 2)

    if price > available_cash:
        rejections.append(f"Share price ₹{price:.2f} exceeds available cash ₹{available_cash:.2f} (no margin/leverage allowed).")
        qty = 0
    else:
        max_pos_budget = min(available_cash * 0.98, total_capital * 0.85)
        qty = math.floor(max_pos_budget / price)
        if qty <= 0 and available_cash >= price * 1.01:
            qty = 1

    gross_inv = round(qty * price, 2)
    buy_ch = calculate_intraday_charges("BUY", gross_inv, exchange).total_charges if qty > 0 else 0.0
    sell_ch = calculate_intraday_charges("SELL", gross_inv, exchange).total_charges if qty > 0 else 0.0
    round_ch = round(buy_ch + sell_ch, 2)
    if qty > 0 and (gross_inv + buy_ch) > available_cash:
        qty = max(0, qty - 1)
        gross_inv = round(qty * price, 2)
        buy_ch = calculate_intraday_charges("BUY", gross_inv, exchange).total_charges if qty > 0 else 0.0
        sell_ch = calculate_intraday_charges("SELL", gross_inv, exchange).total_charges if qty > 0 else 0.0
        round_ch = round(buy_ch + sell_ch, 2)

    max_loss = round(qty * risk_per_share + round_ch, 2) if qty > 0 else 0.0
    pot_profit = round(qty * (target_1 - price) - round_ch, 2) if qty > 0 else 0.0

    # Score 0..100
    score = 48.0 + bullish_tfs * 12.0 - bearish_tfs * 10.0
    if tfs[0].volume_ratio and tfs[0].volume_ratio >= 1.3 and bullish_tfs >= 2:
        score += 6.0
        supporting.append(f"5m intraday volume surge ({tfs[0].volume_ratio}x) confirms buyer momentum.")
    if pot_profit <= 0 and qty > 0:
        score -= 8.0
        rejections.append(f"Expected Target 1 gain is too small relative to intraday charges (₹{round_ch:.2f}).")
    if qty <= 0:
        rejections.append("Affordable whole-share quantity is 0 within cash balance.")
    if bullish_tfs < 2:
        rejections.append(f"Only {bullish_tfs}/{len(tfs)} intraday timeframes (5m/15m/60m) are bullish.")

    score = round(max(0.0, min(100.0, score)), 1)
    can_buy = len(rejections) == 0 and qty >= 1 and score >= 62.0 and rr >= 1.5
    cat = "EQUITY INTRADAY BUY" if can_buy else "NO TRADE"

    if can_buy:
        pro = (
            f"[EQUITY INTRADAY BUY] {company} ({sym}) aligned bullish across {bullish_tfs}/{len(tfs)} intraday charts "
            f"(5m/15m/60m) above VWAP ₹{vwap_ref}. Cash-funded qty: {qty} shares (₹{gross_inv:.2f}), "
            f"SL ₹{stop_loss}, T1 ₹{target_1}, T2 ₹{target_2}, intraday round-trip charges ~₹{round_ch:.2f} (no ₹15.93 DP fee)."
        )
        simple = (
            f"Intraday Setup: {company} ({sym}) 5m/15m/60m charts par VWAP (₹{vwap_ref}) ke upar strong hai. "
            f"Bina leverage ke aap ₹{available_cash:.0f} mein {qty} share ₹{price:.2f} par intraday ke liye dekh sakte hain "
            f"(SL ₹{stop_loss}, Target ₹{target_1}). Dhyan rahe: intraday position aaj hi 15:15 IST se pehle close karni hoti hai!"
        )
    else:
        pro = f"[NO TRADE — INTRADAY] {sym} scored {score}/100. Blockers: {'; '.join(rejections)}"
        simple = f"Abhi {sym} mein safe intraday entry nahi ban rahi: {rejections[0] if rejections else 'momentum weak hai'}."

    return IntradayOpportunity(
        trading_category=cat,
        symbol=sym,
        company_name=company,
        exchange=exchange,
        is_actionable=can_buy,
        current_price=price,
        entry_price=price,
        entry_range=f"₹{price*0.998:.2f} – ₹{price*1.002:.2f}",
        stop_loss=stop_loss,
        target_1=target_1,
        target_2=target_2,
        suggested_quantity=qty,
        investment_required_inr=gross_inv,
        estimated_charges_inr=round_ch,
        max_loss_inr=max_loss,
        potential_profit_inr=pot_profit,
        risk_reward_ratio=rr,
        confidence_score=score,
        timeframes=tfs,
        supporting_factors=supporting[:5],
        risks_and_rejections=rejections[:5],
        professional_analysis=pro,
        simple_explanation=simple,
        data_source=quote.source,
        data_quality=quote.data_quality.value,
        data_timestamp_ist=ts5 or quote.data_timestamp_ist or now_ist.isoformat(timespec="seconds"),
    )


class IntradayScanner:
    def __init__(self, market_engine: IndianMarketDataEngine | None = None) -> None:
        self.engine = market_engine or IndianMarketDataEngine()

    def scan(
        self,
        symbols: list[str],
        available_cash: float = 1000.0,
        total_capital: float = 1000.0,
        held_intraday_map: dict[str, int] | None = None,
        kill_switch_active: bool = False,
        top_n: int = 8,
    ) -> list[IntradayOpportunity]:
        held = held_intraday_map or {}

        def _eval(sym: str) -> IntradayOpportunity:
            return analyze_intraday_stock(
                sym,
                market_engine=self.engine,
                available_cash=available_cash,
                total_capital=total_capital,
                held_intraday_qty=held.get(sym, 0),
                kill_switch_active=kill_switch_active,
            )

        with ThreadPoolExecutor(max_workers=5) as pool:
            items = list(pool.map(_eval, symbols))

        items.sort(
            key=lambda x: (1 if x.is_actionable else 0, 1 if x.suggested_quantity > 0 else 0, x.confidence_score),
            reverse=True,
        )
        return items[:top_n]
