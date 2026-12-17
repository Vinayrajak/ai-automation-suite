"""Technical indicator computation, support/resistance, candlestick patterns, and trend analysis."""

from __future__ import annotations

import numpy as np
import pandas as pd
from pydantic import BaseModel, Field
from ta.momentum import RSIIndicator
from ta.trend import EMAIndicator, MACD, SMAIndicator
from ta.volatility import AverageTrueRange, BollingerBands


class TechnicalReport(BaseModel):
    symbol: str
    last_close: float
    trend_label: str  # UPTREND | DOWNTREND | SIDEWAYS
    stance: str       # BULLISH | NEUTRAL | BEARISH
    score: float      # 0 to 100
    rsi_14: float | None = None
    macd: float | None = None
    macd_signal: float | None = None
    macd_hist: float | None = None
    ema_9: float | None = None
    ema_20: float | None = None
    ema_50: float | None = None
    sma_20: float | None = None
    sma_50: float | None = None
    sma_200: float | None = None
    vwap_20d: float | None = None
    bb_upper: float | None = None
    bb_middle: float | None = None
    bb_lower: float | None = None
    atr_14: float | None = None
    atr_pct: float | None = None
    volume_ratio_20d: float | None = None
    unusual_volume: bool = False
    momentum_10d_pct: float | None = None
    momentum_20d_pct: float | None = None
    support_levels: list[float] = Field(default_factory=list)
    resistance_levels: list[float] = Field(default_factory=list)
    candlestick_patterns: list[str] = Field(default_factory=list)
    reversal_signals: list[str] = Field(default_factory=list)
    bullish_factors: list[str] = Field(default_factory=list)
    bearish_factors: list[str] = Field(default_factory=list)
    suggested_stop_loss: float | None = None
    suggested_target_1: float | None = None
    suggested_target_2: float | None = None


def _r(val: float | None, digits: int = 2) -> float | None:
    if val is None or pd.isna(val) or not np.isfinite(val):
        return None
    return round(float(val), digits)


def _detect_candlesticks(df: pd.DataFrame) -> list[str]:
    if len(df) < 3:
        return []
    patterns: list[str] = []
    c1 = df.iloc[-1]
    c0 = df.iloc[-2]

    o1, h1, l1, cl1 = float(c1["Open"]), float(c1["High"]), float(c1["Low"]), float(c1["Close"])
    o0, cl0 = float(c0["Open"]), float(c0["Close"])

    body1 = abs(cl1 - o1)
    rng1 = max(h1 - l1, 1e-6)
    upper_wick = h1 - max(o1, cl1)
    lower_wick = min(o1, cl1) - l1

    if body1 / rng1 <= 0.12:
        patterns.append("Doji (Indecision)")
    if lower_wick >= 2.0 * max(body1, 0.01) and upper_wick <= body1 * 0.6:
        patterns.append("Hammer / Bullish Pin Bar")
    if upper_wick >= 2.0 * max(body1, 0.01) and lower_wick <= body1 * 0.6:
        patterns.append("Shooting Star / Rejection Wick")
    if cl0 < o0 and cl1 > o1 and cl1 >= o0 and o1 <= cl0:
        patterns.append("Bullish Engulfing")
    if cl0 > o0 and cl1 < o1 and o1 >= cl0 and cl1 <= o0:
        patterns.append("Bearish Engulfing")

    return patterns


def _find_support_resistance(df: pd.DataFrame, last_close: float) -> tuple[list[float], list[float]]:
    recent = df.tail(60)
    lows = recent["Low"].dropna().values
    highs = recent["High"].dropna().values

    supports = sorted(
        {
            round(float(np.percentile(lows, 10)), 2),
            round(float(recent["Low"].tail(20).min()), 2),
        }
    )
    resistances = sorted(
        {
            round(float(recent["High"].tail(20).max()), 2),
            round(float(np.percentile(highs, 90)), 2),
        }
    )
    supports = [s for s in supports if s < last_close] or [round(last_close * 0.96, 2)]
    resistances = [r for r in resistances if r > last_close] or [round(last_close * 1.05, 2)]
    return supports[:2], resistances[:2]


def analyze_technicals(symbol: str, df: pd.DataFrame) -> TechnicalReport:
    if df is None or df.empty or len(df) < 25:
        last_c = float(df["Close"].iloc[-1]) if df is not None and not df.empty else 0.0
        return TechnicalReport(
            symbol=symbol,
            last_close=round(last_c, 2),
            trend_label="INSUFFICIENT_DATA",
            stance="NEUTRAL",
            score=50.0,
            bearish_factors=["Insufficient historical candles (<25 bars) for full technical evaluation."],
        )

    close = df["Close"].astype(float)
    high = df["High"].astype(float)
    low = df["Low"].astype(float)
    vol = df["Volume"].astype(float) if "Volume" in df else pd.Series(0.0, index=df.index)

    last_close = float(close.iloc[-1])

    rsi = RSIIndicator(close=close, window=14).rsi().iloc[-1]
    macd_ind = MACD(close=close, window_slow=26, window_fast=12, window_sign=9)
    macd_val = macd_ind.macd().iloc[-1]
    macd_sig = macd_ind.macd_signal().iloc[-1]
    macd_hist = macd_ind.macd_diff().iloc[-1]
    prev_macd_hist = macd_ind.macd_diff().iloc[-2] if len(close) >= 2 else macd_hist

    ema_9 = EMAIndicator(close=close, window=9).ema_indicator().iloc[-1]
    ema_20 = EMAIndicator(close=close, window=20).ema_indicator().iloc[-1]
    ema_50 = EMAIndicator(close=close, window=50).ema_indicator().iloc[-1] if len(close) >= 50 else None
    sma_20 = SMAIndicator(close=close, window=20).sma_indicator().iloc[-1]
    sma_50 = SMAIndicator(close=close, window=50).sma_indicator().iloc[-1] if len(close) >= 50 else None
    sma_200 = SMAIndicator(close=close, window=200).sma_indicator().iloc[-1] if len(close) >= 200 else None

    bb = BollingerBands(close=close, window=20, window_dev=2)
    bb_upper = bb.bollinger_hband().iloc[-1]
    bb_mid = bb.bollinger_mavg().iloc[-1]
    bb_lower = bb.bollinger_lband().iloc[-1]

    atr_14 = AverageTrueRange(high=high, low=low, close=close, window=14).average_true_range().iloc[-1]
    atr_pct = (atr_14 / last_close * 100.0) if (last_close > 0 and pd.notna(atr_14)) else None

    # 20-day rolling VWAP proxy on daily OHLCV
    typical_price = (high + low + close) / 3.0
    vol_tail = vol.tail(20)
    vwap_20d = float((typical_price.tail(20) * vol_tail).sum() / vol_tail.sum()) if vol_tail.sum() > 0 else float(sma_20)

    avg_vol_20 = float(vol.tail(20).mean()) if len(vol) >= 20 else float(vol.mean())
    last_vol = float(vol.iloc[-1])
    vol_ratio = (last_vol / avg_vol_20) if avg_vol_20 > 0 else None
    unusual_vol = bool(vol_ratio is not None and vol_ratio >= 1.5)

    mom_10d = ((last_close / float(close.iloc[-11])) - 1.0) * 100.0 if len(close) >= 11 else None
    mom_20d = ((last_close / float(close.iloc[-21])) - 1.0) * 100.0 if len(close) >= 21 else None

    patterns = _detect_candlesticks(df)
    supports, resistances = _find_support_resistance(df, last_close)

    # Scoring & structured rationale (0..100)
    score = 50.0
    bullish: list[str] = []
    bearish: list[str] = []
    reversals: list[str] = []

    if pd.notna(ema_20) and last_close > ema_20:
        score += 8
        bullish.append(f"Price (₹{last_close:.2f}) is trading above 20-EMA (₹{ema_20:.2f}), showing short-term strength.")
    elif pd.notna(ema_20):
        score -= 8
        bearish.append(f"Price (₹{last_close:.2f}) is below 20-EMA (₹{ema_20:.2f}), showing short-term weakness.")

    if ema_50 is not None and pd.notna(ema_50):
        if last_close > ema_50:
            score += 8
            bullish.append(f"Price is above 50-EMA (₹{ema_50:.2f}), confirming medium-term uptrend.")
        else:
            score -= 8
            bearish.append(f"Price is below 50-EMA (₹{ema_50:.2f}), indicating medium-term resistance.")

    if sma_200 is not None and pd.notna(sma_200):
        if last_close > sma_200:
            score += 6
            bullish.append(f"Long-term trend intact above 200-SMA (₹{sma_200:.2f}).")
        else:
            score -= 6
            bearish.append(f"Trading below long-term 200-SMA (₹{sma_200:.2f}).")

    if pd.notna(rsi):
        if 45 <= rsi <= 65:
            score += 8
            bullish.append(f"RSI(14) at {rsi:.1f} is in a healthy bullish momentum zone without being overbought.")
        elif 30 <= rsi < 45:
            score += 3
            bullish.append(f"RSI(14) at {rsi:.1f} is recovering from lower levels.")
        elif rsi < 30:
            score += 5
            reversals.append(f"RSI(14) oversold at {rsi:.1f} — potential mean-reversion bounce setup.")
        elif rsi > 72:
            score -= 10
            bearish.append(f"RSI(14) is overbought at {rsi:.1f} — elevated pullback risk.")
            reversals.append("Overbought RSI exhaustion risk.")

    if pd.notna(macd_hist):
        if macd_hist > 0 and prev_macd_hist <= 0:
            score += 10
            reversals.append("Fresh bullish MACD histogram crossover.")
            bullish.append("MACD crossed above its signal line.")
        elif macd_hist > 0:
            score += 6
            bullish.append("MACD remains positive above signal line.")
        elif macd_hist < 0 and prev_macd_hist >= 0:
            score -= 10
            reversals.append("Fresh bearish MACD crossover.")
            bearish.append("MACD crossed below its signal line.")
        else:
            score -= 6
            bearish.append("MACD momentum is negative.")

    if last_close > vwap_20d:
        score += 4
        bullish.append(f"Trading above 20-day VWAP (₹{vwap_20d:.2f}).")
    else:
        score -= 4
        bearish.append(f"Trading below 20-day VWAP (₹{vwap_20d:.2f}).")

    if unusual_vol and mom_10d is not None:
        if mom_10d > 0:
            score += 6
            bullish.append(f"Strong volume confirmation ({vol_ratio:.2f}x 20-day average) on upward move.")
        else:
            score -= 6
            bearish.append(f"Heavy volume ({vol_ratio:.2f}x 20-day average) on downward pressure.")

    if pd.notna(bb_lower) and last_close <= bb_lower * 1.015:
        reversals.append("Price near lower Bollinger Band — potential support test.")
    if pd.notna(bb_upper) and last_close >= bb_upper * 0.99:
        bearish.append("Price pressing upper Bollinger Band — limited immediate upside room.")

    score = round(max(0.0, min(100.0, score)), 1)

    if ema_50 is not None and pd.notna(ema_50) and last_close > ema_20 > ema_50:
        trend_label = "UPTREND"
    elif ema_50 is not None and pd.notna(ema_50) and last_close < ema_20 < ema_50:
        trend_label = "DOWNTREND"
    else:
        trend_label = "SIDEWAYS"

    if score >= 62:
        stance = "BULLISH"
    elif score <= 40:
        stance = "BEARISH"
    else:
        stance = "NEUTRAL"

    # ATR-based risk-calibrated stop-loss & targets (never unrealistic)
    atr_val = float(atr_14) if pd.notna(atr_14) and atr_14 > 0 else last_close * 0.025
    sl_support = supports[-1] * 0.992 if supports else last_close - 1.5 * atr_val
    sl_atr = last_close - 1.5 * atr_val
    suggested_sl = round(max(min(sl_atr, sl_support), last_close * 0.88), 2)
    risk_dist = max(last_close - suggested_sl, last_close * 0.015)
    target_1 = round(last_close + 1.8 * risk_dist, 2)
    target_2 = round(last_close + 3.0 * risk_dist, 2)

    return TechnicalReport(
        symbol=symbol,
        last_close=round(last_close, 2),
        trend_label=trend_label,
        stance=stance,
        score=score,
        rsi_14=_r(rsi),
        macd=_r(macd_val),
        macd_signal=_r(macd_sig),
        macd_hist=_r(macd_hist),
        ema_9=_r(ema_9),
        ema_20=_r(ema_20),
        ema_50=_r(ema_50),
        sma_20=_r(sma_20),
        sma_50=_r(sma_50),
        sma_200=_r(sma_200),
        vwap_20d=_r(vwap_20d),
        bb_upper=_r(bb_upper),
        bb_middle=_r(bb_mid),
        bb_lower=_r(bb_lower),
        atr_14=_r(atr_14),
        atr_pct=_r(atr_pct),
        volume_ratio_20d=_r(vol_ratio),
        unusual_volume=unusual_vol,
        momentum_10d_pct=_r(mom_10d),
        momentum_20d_pct=_r(mom_20d),
        support_levels=supports,
        resistance_levels=resistances,
        candlestick_patterns=patterns,
        reversal_signals=reversals,
        bullish_factors=bullish,
        bearish_factors=bearish,
        suggested_stop_loss=suggested_sl,
        suggested_target_1=target_1,
        suggested_target_2=target_2,
    )
