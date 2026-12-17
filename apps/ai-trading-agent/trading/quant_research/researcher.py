"""Quantitative strategy comparison, volatility/risk analytics, and overfitting detection using vectorbt."""

from __future__ import annotations

import numpy as np
import pandas as pd
import vectorbt as vbt
from pydantic import BaseModel, Field


class StrategyComparisonRow(BaseModel):
    strategy_name: str
    in_sample_return_pct: float
    out_of_sample_return_pct: float
    full_return_pct: float
    sharpe_ratio: float
    max_drawdown_pct: float
    win_rate_pct: float
    num_trades: int
    overfit_warning: bool


class QuantResearchReport(BaseModel):
    symbol: str
    stance: str            # FAVORABLE | NEUTRAL | HIGH_RISK
    score: float           # 0 to 100
    annualized_volatility_pct: float
    annualized_return_pct: float
    historical_max_drawdown_pct: float
    sharpe_estimate: float
    best_strategy: str
    overfitting_detected: bool
    strategy_comparisons: list[StrategyComparisonRow] = Field(default_factory=list)
    summary: str


def _safe_float(v: float, default: float = 0.0) -> float:
    if v is None or pd.isna(v) or not np.isfinite(v):
        return default
    return round(float(v), 2)


def _run_vbt_eval(close: pd.Series, entries: pd.Series, exits: pd.Series, fees: float = 0.0015) -> dict[str, float]:
    if len(close) < 20 or entries.sum() == 0:
        return {"return_pct": 0.0, "sharpe": 0.0, "max_dd_pct": 0.0, "win_rate_pct": 0.0, "trades": 0}
    pf = vbt.Portfolio.from_signals(
        close,
        entries=entries.fillna(False),
        exits=exits.fillna(False),
        init_cash=1000.0,
        fees=fees,
        slippage=0.001,
        freq="1D",
    )
    stats = pf.stats()
    trades_count = int(stats.get("Total Trades", 0) or 0)
    win_rate = _safe_float(stats.get("Win Rate [%]", 0.0))
    return {
        "return_pct": _safe_float(pf.total_return() * 100.0),
        "sharpe": _safe_float(stats.get("Sharpe Ratio", 0.0)),
        "max_dd_pct": _safe_float(abs(pf.max_drawdown() * 100.0)),
        "win_rate_pct": win_rate,
        "trades": trades_count,
    }


def evaluate_quant_research(symbol: str, df: pd.DataFrame) -> QuantResearchReport:
    if df is None or df.empty or len(df) < 80:
        return QuantResearchReport(
            symbol=symbol,
            stance="NEUTRAL",
            score=50.0,
            annualized_volatility_pct=0.0,
            annualized_return_pct=0.0,
            historical_max_drawdown_pct=0.0,
            sharpe_estimate=0.0,
            best_strategy="Insufficient History",
            overfitting_detected=False,
            summary="Need at least 80 trading days of OHLCV data for out-of-sample quant validation.",
        )

    close = df["Close"].astype(float)
    returns = close.pct_change().dropna()
    ann_vol = float(returns.std() * np.sqrt(252) * 100.0) if len(returns) > 5 else 0.0
    ann_ret = float(((close.iloc[-1] / close.iloc[0]) ** (252 / max(len(close), 1)) - 1.0) * 100.0)
    cum_max = close.cummax()
    hist_dd = float(((close / cum_max) - 1.0).min() * 100.0)
    sharpe_est = float((returns.mean() / returns.std()) * np.sqrt(252)) if returns.std() > 0 else 0.0

    # Strategy 1: EMA 10/30 Trend Crossover
    ema10 = close.ewm(span=10, adjust=False).mean()
    ema30 = close.ewm(span=30, adjust=False).mean()
    s1_ent = (ema10 > ema30) & (ema10.shift(1) <= ema30.shift(1))
    s1_ex = (ema10 < ema30) & (ema10.shift(1) >= ema30.shift(1))

    # Strategy 2: RSI Mean-Reversion (buy oversold bounce <35, exit >65)
    delta = close.diff()
    gain = delta.clip(lower=0).rolling(14).mean()
    loss = (-delta.clip(upper=0)).rolling(14).mean()
    rs = gain / loss.replace(0, np.nan)
    rsi = 100.0 - (100.0 / (1.0 + rs))
    s2_ent = (rsi < 35) & (rsi.shift(1) >= 35)
    s2_ex = (rsi > 65) & (rsi.shift(1) <= 65)

    # Strategy 3: 20-day Donchian Breakout
    roll_high = close.rolling(20).max().shift(1)
    roll_low = close.rolling(10).min().shift(1)
    s3_ent = close > roll_high
    s3_ex = close < roll_low

    split_idx = int(len(close) * 0.70)
    strategies = [
        ("EMA 10/30 Crossover", s1_ent, s1_ex),
        ("RSI Mean-Reversion (35/65)", s2_ent, s2_ex),
        ("20D Breakout / 10D Trailing Exit", s3_ent, s3_ex),
    ]

    rows: list[StrategyComparisonRow] = []
    for name, ent, ex in strategies:
        is_m = _run_vbt_eval(close.iloc[:split_idx], ent.iloc[:split_idx], ex.iloc[:split_idx])
        oos_m = _run_vbt_eval(close.iloc[split_idx:], ent.iloc[split_idx:], ex.iloc[split_idx:])
        full_m = _run_vbt_eval(close, ent, ex)
        # Flag overfitting if in-sample return > 10% while out-of-sample flips negative by >5%
        overfit = (is_m["return_pct"] > 10.0 and oos_m["return_pct"] < -5.0) or (
            is_m["return_pct"] - oos_m["return_pct"] > 25.0 and oos_m["return_pct"] <= 0
        )
        rows.append(
            StrategyComparisonRow(
                strategy_name=name,
                in_sample_return_pct=is_m["return_pct"],
                out_of_sample_return_pct=oos_m["return_pct"],
                full_return_pct=full_m["return_pct"],
                sharpe_ratio=full_m["sharpe"],
                max_drawdown_pct=full_m["max_dd_pct"],
                win_rate_pct=full_m["win_rate_pct"],
                num_trades=int(full_m["trades"]),
                overfit_warning=overfit,
            )
        )

    best_row = max(rows, key=lambda r: (r.out_of_sample_return_pct, r.sharpe_ratio))
    overfit_any = any(r.overfit_warning for r in rows) and best_row.out_of_sample_return_pct <= 0

    score = 50.0
    if best_row.out_of_sample_return_pct > 2.0:
        score += 15
    elif best_row.out_of_sample_return_pct < -5.0:
        score -= 10
    if sharpe_est > 0.8:
        score += 12
    elif sharpe_est < 0:
        score -= 10
    if ann_vol > 45.0:
        score -= 12
    elif ann_vol < 28.0:
        score += 8
    if overfit_any:
        score -= 10

    score = round(max(0.0, min(100.0, score)), 1)
    if score >= 62:
        stance = "FAVORABLE"
    elif score <= 40 or ann_vol > 55.0:
        stance = "HIGH_RISK"
    else:
        stance = "NEUTRAL"

    summary = (
        f"Quant check ({len(close)}d, vectorbt): Annualized vol {ann_vol:.1f}%, Sharpe {sharpe_est:.2f}. "
        f"Best OOS strategy: {best_row.strategy_name} ({best_row.out_of_sample_return_pct:+.2f}% OOS). "
        f"{'Overfitting risk flagged!' if overfit_any else 'No severe OOS degradation detected.'}"
    )

    return QuantResearchReport(
        symbol=symbol,
        stance=stance,
        score=score,
        annualized_volatility_pct=_safe_float(ann_vol),
        annualized_return_pct=_safe_float(ann_ret),
        historical_max_drawdown_pct=_safe_float(abs(hist_dd)),
        sharpe_estimate=_safe_float(sharpe_est),
        best_strategy=best_row.strategy_name,
        overfitting_detected=overfit_any,
        strategy_comparisons=rows,
        summary=summary,
    )
