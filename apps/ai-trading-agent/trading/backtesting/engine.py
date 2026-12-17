"""Indian Delivery Cash Equity Backtesting Engine with exact statutory charges, slippage, no look-ahead bias, and walk-forward OOS validation."""

from __future__ import annotations

import math
from enum import Enum
from typing import Any

import numpy as np
import pandas as pd
import vectorbt as vbt
from pydantic import BaseModel, Field

from trading.database import BacktestRunRecord, SessionLocal
from trading.market_data import IndianMarketDataEngine, normalize_indian_symbol
from trading.risk_management import calculate_delivery_charges


class StrategyName(str, Enum):
    EMA_CROSSOVER = "EMA_CROSSOVER"
    RSI_MEAN_REVERSION = "RSI_MEAN_REVERSION"
    DONCHIAN_BREAKOUT = "DONCHIAN_BREAKOUT"
    SMA_TREND_FILTER = "SMA_TREND_FILTER"


class BacktestTrade(BaseModel):
    entry_date: str
    exit_date: str
    quantity: int
    entry_price: float
    exit_price: float
    gross_pnl_inr: float
    charges_inr: float
    net_pnl_inr: float
    return_pct: float
    exit_reason: str


class WalkForwardSplitMetrics(BaseModel):
    fold_label: str
    period_start: str
    period_end: str
    total_return_pct: float
    net_profit_inr: float
    win_rate_pct: float
    num_trades: int
    max_drawdown_pct: float


class BacktestReport(BaseModel):
    symbol: str
    exchange: str
    strategy_name: str
    period: str
    initial_capital_inr: float
    final_equity_inr: float
    total_return_pct: float
    net_profit_inr: float
    total_charges_inr: float
    max_drawdown_pct: float
    win_rate_pct: float
    profit_factor: float | None = None
    avg_profit_inr: float
    avg_loss_inr: float
    realized_risk_reward: float | None = None
    sharpe_ratio: float | None = None
    num_trades: int
    vectorbt_reference_return_pct: float | None = None
    walk_forward_splits: list[WalkForwardSplitMetrics] = Field(default_factory=list)
    equity_curve: list[dict[str, Any]] = Field(default_factory=list)
    trades: list[BacktestTrade] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    disclaimer: str = (
        "Historical backtest results include Indian statutory delivery charges & slippage, "
        "but past performance never guarantees future returns."
    )


def _generate_signals(df: pd.DataFrame, strategy: StrategyName) -> tuple[pd.Series, pd.Series]:
    close = df["Close"].astype(float)
    if strategy == StrategyName.EMA_CROSSOVER:
        fast = close.ewm(span=10, adjust=False).mean()
        slow = close.ewm(span=30, adjust=False).mean()
        ent = (fast > slow) & (fast.shift(1) <= slow.shift(1))
        ex = (fast < slow) & (fast.shift(1) >= slow.shift(1))
    elif strategy == StrategyName.RSI_MEAN_REVERSION:
        delta = close.diff()
        gain = delta.clip(lower=0).rolling(14).mean()
        loss = (-delta.clip(upper=0)).rolling(14).mean()
        rs = gain / loss.replace(0, np.nan)
        rsi = 100.0 - (100.0 / (1.0 + rs))
        ent = (rsi < 35) & (rsi.shift(1) >= 35)
        ex = (rsi > 65) & (rsi.shift(1) <= 65)
    elif strategy == StrategyName.DONCHIAN_BREAKOUT:
        hi = close.rolling(20).max().shift(1)
        lo = close.rolling(10).min().shift(1)
        ent = close > hi
        ex = close < lo
    else:  # SMA_TREND_FILTER
        sma20 = close.rolling(20).mean()
        sma50 = close.rolling(50).mean()
        ent = (close > sma20) & (sma20 > sma50)
        ex = (close < sma20) | (sma20 < sma50)

    # Shift signals by 1 bar so signal observed on bar t close executes at bar t+1 open (zero look-ahead bias!)
    return ent.shift(1).fillna(False).astype(bool), ex.shift(1).fillna(False).astype(bool)


class IndianBacktestEngine:
    """Whole-share Indian delivery backtester with exact statutory taxes & walk-forward validation."""

    def __init__(self, market_engine: IndianMarketDataEngine | None = None) -> None:
        self.engine = market_engine or IndianMarketDataEngine()

    def _simulate_slice(
        self,
        df: pd.DataFrame,
        exchange: str,
        strategy: StrategyName,
        initial_capital: float,
        slippage_bps: float = 5.0,
        brokerage_rate: float = 0.0,
        include_dp_charge: bool = True,
        stop_loss_pct: float = 0.07,
    ) -> dict[str, Any]:
        entries, exits = _generate_signals(df, strategy)
        cash = float(initial_capital)
        qty = 0
        entry_price = 0.0
        entry_buy_charges = 0.0
        entry_date = ""
        total_charges = 0.0
        trades: list[BacktestTrade] = []
        equity_curve: list[dict[str, Any]] = []
        slip = slippage_bps / 10_000.0

        for idx in range(len(df)):
            row = df.iloc[idx]
            dt_str = str(pd.Timestamp(df.index[idx]).date())
            open_p = float(row["Open"])
            close_p = float(row["Close"])
            low_p = float(row["Low"])

            # Stop-loss check intraday on Low if holding
            if qty > 0:
                sl_level = entry_price * (1.0 - stop_loss_pct)
                if low_p <= sl_level or bool(exits.iloc[idx]):
                    raw_exit = min(open_p, sl_level) if low_p <= sl_level else open_p
                    reason = "Stop-Loss Hit" if low_p <= sl_level else "Strategy Exit Signal"
                    exec_exit = round(raw_exit * (1.0 - slip), 2)
                    gross_exit = round(exec_exit * qty, 2)
                    sell_ch = calculate_delivery_charges(
                        "SELL", gross_exit, exchange, brokerage_rate=brokerage_rate, include_dp_on_sell=include_dp_charge
                    ).total_charges
                    total_charges += sell_ch
                    cash += round(gross_exit - sell_ch, 2)
                    gross_pnl = round((exec_exit - entry_price) * qty, 2)
                    round_charges = round(entry_buy_charges + sell_ch, 2)
                    net_pnl = round(gross_pnl - round_charges, 2)
                    ret_pct = round((net_pnl / (entry_price * qty + entry_buy_charges)) * 100.0, 2)
                    trades.append(
                        BacktestTrade(
                            entry_date=entry_date,
                            exit_date=dt_str,
                            quantity=qty,
                            entry_price=entry_price,
                            exit_price=exec_exit,
                            gross_pnl_inr=gross_pnl,
                            charges_inr=round_charges,
                            net_pnl_inr=net_pnl,
                            return_pct=ret_pct,
                            exit_reason=reason,
                        )
                    )
                    qty = 0
                    entry_price = 0.0
                    entry_buy_charges = 0.0

            # Entry on next-bar open
            if qty == 0 and bool(entries.iloc[idx]):
                exec_buy = round(open_p * (1.0 + slip), 2)
                if exec_buy > 0 and cash >= exec_buy * 1.005:
                    # Leave 0.5% room for buy charges
                    max_q = math.floor((cash * 0.995) / exec_buy)
                    if max_q >= 1:
                        gross_buy = round(exec_buy * max_q, 2)
                        buy_ch = calculate_delivery_charges(
                            "BUY", gross_buy, exchange, brokerage_rate=brokerage_rate, include_dp_on_sell=False
                        ).total_charges
                        if gross_buy + buy_ch > cash and max_q > 1:
                            max_q -= 1
                            gross_buy = round(exec_buy * max_q, 2)
                            buy_ch = calculate_delivery_charges(
                                "BUY", gross_buy, exchange, brokerage_rate=brokerage_rate, include_dp_on_sell=False
                            ).total_charges
                        if gross_buy + buy_ch <= cash and max_q >= 1:
                            cash = round(cash - (gross_buy + buy_ch), 2)
                            total_charges += buy_ch
                            qty = max_q
                            entry_price = exec_buy
                            entry_buy_charges = buy_ch
                            entry_date = dt_str

            mtm_equity = round(cash + qty * close_p, 2)
            equity_curve.append({"date": dt_str, "equity": mtm_equity, "close": round(close_p, 2)})

        # Mark-to-market close at end if still open
        if qty > 0 and len(df) > 0:
            last_close = float(df["Close"].iloc[-1])
            dt_str = str(pd.Timestamp(df.index[-1]).date())
            exec_exit = round(last_close * (1.0 - slip), 2)
            gross_exit = round(exec_exit * qty, 2)
            sell_ch = calculate_delivery_charges(
                "SELL", gross_exit, exchange, brokerage_rate=brokerage_rate, include_dp_on_sell=include_dp_charge
            ).total_charges
            total_charges += sell_ch
            cash += round(gross_exit - sell_ch, 2)
            gross_pnl = round((exec_exit - entry_price) * qty, 2)
            round_charges = round(entry_buy_charges + sell_ch, 2)
            net_pnl = round(gross_pnl - round_charges, 2)
            ret_pct = round((net_pnl / (entry_price * qty + entry_buy_charges)) * 100.0, 2)
            trades.append(
                BacktestTrade(
                    entry_date=entry_date,
                    exit_date=dt_str,
                    quantity=qty,
                    entry_price=entry_price,
                    exit_price=exec_exit,
                    gross_pnl_inr=gross_pnl,
                    charges_inr=round_charges,
                    net_pnl_inr=net_pnl,
                    return_pct=ret_pct,
                    exit_reason="End-of-Test Closeout",
                )
            )
            equity_curve[-1]["equity"] = round(cash, 2)

        final_eq = round(cash, 2)
        eq_series = pd.Series([pt["equity"] for pt in equity_curve], dtype=float)
        dd_series = (eq_series / eq_series.cummax()) - 1.0 if len(eq_series) else pd.Series([0.0])
        max_dd_pct = round(abs(float(dd_series.min())) * 100.0, 2)

        daily_rets = eq_series.pct_change().dropna()
        sharpe = None
        if len(daily_rets) > 10 and daily_rets.std() > 0:
            sharpe = round(float((daily_rets.mean() / daily_rets.std()) * np.sqrt(252)), 2)

        wins = [t.net_pnl_inr for t in trades if t.net_pnl_inr > 0]
        losses = [t.net_pnl_inr for t in trades if t.net_pnl_inr <= 0]
        win_rate = round((len(wins) / len(trades)) * 100.0, 2) if trades else 0.0
        avg_profit = round(float(np.mean(wins)), 2) if wins else 0.0
        avg_loss = round(float(np.mean(losses)), 2) if losses else 0.0
        gross_wins = sum(wins)
        gross_losses = abs(sum(losses))
        profit_factor = round(gross_wins / gross_losses, 2) if gross_losses > 0 else (99.0 if gross_wins > 0 else None)
        realized_rr = round(avg_profit / abs(avg_loss), 2) if avg_loss < 0 else None

        return {
            "final_equity": final_eq,
            "total_return_pct": round(((final_eq - initial_capital) / initial_capital) * 100.0, 2),
            "net_profit_inr": round(final_eq - initial_capital, 2),
            "total_charges_inr": round(total_charges, 2),
            "max_drawdown_pct": max_dd_pct,
            "win_rate_pct": win_rate,
            "profit_factor": profit_factor,
            "avg_profit_inr": avg_profit,
            "avg_loss_inr": avg_loss,
            "realized_risk_reward": realized_rr,
            "sharpe_ratio": sharpe,
            "num_trades": len(trades),
            "equity_curve": equity_curve,
            "trades": trades,
        }

    def run_backtest(
        self,
        raw_symbol: str,
        strategy: StrategyName = StrategyName.EMA_CROSSOVER,
        period: str = "2y",
        initial_capital: float = 1000.0,
        slippage_bps: float = 5.0,
        include_dp_charge: bool = True,
        persist: bool = True,
    ) -> BacktestReport:
        sym, _, exchange = normalize_indian_symbol(raw_symbol)
        df, quality, _, stale_reason = self.engine.get_ohlcv(sym, period=period, interval="1d")
        if df.empty or len(df) < 60:
            raise ValueError(f"Insufficient historical data for {sym} ({stale_reason or 'empty OHLCV'}).")

        warnings: list[str] = []
        min_price = float(df["Open"].min())
        if initial_capital < min_price:
            warnings.append(
                f"Initial capital ₹{initial_capital:.2f} is below the stock's minimum share price (₹{min_price:.2f}); "
                "whole-share constraint prevented entering trades."
            )

        full_res = self._simulate_slice(
            df, exchange, strategy, initial_capital, slippage_bps=slippage_bps, include_dp_charge=include_dp_charge
        )

        # vectorbt reference check (continuous fractional benchmark for comparison)
        vbt_ret = None
        try:
            ent, ex = _generate_signals(df, strategy)
            pf = vbt.Portfolio.from_signals(
                df["Close"].astype(float), entries=ent, exits=ex, init_cash=initial_capital, fees=0.0015, freq="1D"
            )
            vbt_ret = round(float(pf.total_return() * 100.0), 2)
        except Exception:
            pass

        # Walk-forward 70% In-Sample / 30% Out-of-Sample validation
        split_idx = int(len(df) * 0.70)
        is_df = df.iloc[:split_idx]
        oos_df = df.iloc[split_idx:]
        is_res = self._simulate_slice(
            is_df, exchange, strategy, initial_capital, slippage_bps=slippage_bps, include_dp_charge=include_dp_charge
        )
        oos_res = self._simulate_slice(
            oos_df, exchange, strategy, initial_capital, slippage_bps=slippage_bps, include_dp_charge=include_dp_charge
        )

        splits = [
            WalkForwardSplitMetrics(
                fold_label="In-Sample (70%)",
                period_start=str(pd.Timestamp(is_df.index[0]).date()),
                period_end=str(pd.Timestamp(is_df.index[-1]).date()),
                total_return_pct=is_res["total_return_pct"],
                net_profit_inr=is_res["net_profit_inr"],
                win_rate_pct=is_res["win_rate_pct"],
                num_trades=is_res["num_trades"],
                max_drawdown_pct=is_res["max_drawdown_pct"],
            ),
            WalkForwardSplitMetrics(
                fold_label="Out-of-Sample (30%)",
                period_start=str(pd.Timestamp(oos_df.index[0]).date()),
                period_end=str(pd.Timestamp(oos_df.index[-1]).date()),
                total_return_pct=oos_res["total_return_pct"],
                net_profit_inr=oos_res["net_profit_inr"],
                win_rate_pct=oos_res["win_rate_pct"],
                num_trades=oos_res["num_trades"],
                max_drawdown_pct=oos_res["max_drawdown_pct"],
            ),
        ]

        if include_dp_charge and initial_capital <= 2000 and full_res["num_trades"] > 0:
            warnings.append(
                f"Micro-capital fee drag: ₹15.93 DP sell charge per exit totaled ₹{full_res['total_charges_inr']:.2f} "
                f"across {full_res['num_trades']} trade(s) on ₹{initial_capital:.0f} capital."
            )

        report = BacktestReport(
            symbol=sym,
            exchange=exchange,
            strategy_name=strategy.value,
            period=period,
            initial_capital_inr=initial_capital,
            final_equity_inr=full_res["final_equity"],
            total_return_pct=full_res["total_return_pct"],
            net_profit_inr=full_res["net_profit_inr"],
            total_charges_inr=full_res["total_charges_inr"],
            max_drawdown_pct=full_res["max_drawdown_pct"],
            win_rate_pct=full_res["win_rate_pct"],
            profit_factor=full_res["profit_factor"],
            avg_profit_inr=full_res["avg_profit_inr"],
            avg_loss_inr=full_res["avg_loss_inr"],
            realized_risk_reward=full_res["realized_risk_reward"],
            sharpe_ratio=full_res["sharpe_ratio"],
            num_trades=full_res["num_trades"],
            vectorbt_reference_return_pct=vbt_ret,
            walk_forward_splits=splits,
            equity_curve=full_res["equity_curve"],
            trades=full_res["trades"],
            warnings=warnings,
        )

        if persist:
            try:
                with SessionLocal() as db:
                    db.add(
                        BacktestRunRecord(
                            symbol=sym,
                            strategy_name=strategy.value,
                            initial_capital=initial_capital,
                            total_return_pct=report.total_return_pct,
                            net_profit_inr=report.net_profit_inr,
                            max_drawdown_pct=report.max_drawdown_pct,
                            win_rate_pct=report.win_rate_pct,
                            sharpe_ratio=report.sharpe_ratio,
                            num_trades=report.num_trades,
                            result_json=report.model_dump_json(),
                        )
                    )
                    db.commit()
            except Exception:
                pass

        return report

    def compare_strategies(
        self, raw_symbol: str, period: str = "2y", initial_capital: float = 1000.0
    ) -> list[BacktestReport]:
        return [
            self.run_backtest(raw_symbol, strategy=s, period=period, initial_capital=initial_capital, persist=False)
            for s in StrategyName
        ]
