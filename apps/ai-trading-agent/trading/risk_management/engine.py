"""Hard non-overridable Risk Management Engine for beginner-safe INR delivery trading."""

from __future__ import annotations

import math
from pydantic import BaseModel, Field

from trading.config import Settings, get_settings
from trading.market_data.providers import DataQuality, MarketQuote
from trading.risk_management.charges import calculate_delivery_charges


class RiskAssessment(BaseModel):
    symbol: str
    approved: bool
    decision: str          # APPROVED | REJECTED | NO_TRADE
    suggested_quantity: int = 0
    estimated_investment_inr: float = 0.0
    estimated_buy_charges_inr: float = 0.0
    estimated_roundtrip_charges_inr: float = 0.0
    max_planned_loss_inr: float = 0.0
    potential_profit_t1_inr: float = 0.0
    risk_reward_ratio: float | None = None
    position_pct_of_capital: float = 0.0
    checks_passed: list[str] = Field(default_factory=list)
    rejection_reasons: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class RiskManager:
    """Deterministic risk manager with veto authority over AI agents."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()

    def evaluate_buy_trade(
        self,
        quote: MarketQuote,
        stop_loss: float | None,
        target_1: float | None,
        total_capital: float,
        available_cash: float,
        current_invested_value: float,
        current_holdings_count: int,
        already_held_symbol: bool = False,
        annualized_volatility_pct: float = 25.0,
        daily_realised_loss: float = 0.0,
        kill_switch_active: bool = False,
        max_risk_per_trade_pct: float | None = None,
        max_position_pct: float | None = None,
    ) -> RiskAssessment:
        passed: list[str] = []
        rejections: list[str] = []
        warnings: list[str] = []

        risk_pct = max_risk_per_trade_pct or self.settings.max_risk_per_trade_pct
        pos_pct = max_position_pct or self.settings.max_position_pct

        # 1. Global kill switch
        if kill_switch_active or self.settings.global_kill_switch:
            rejections.append("Global trading kill switch is ACTIVE. All new entries are blocked.")

        # 2. Verified non-stale data gate
        if quote.data_quality == DataQuality.UNAVAILABLE or quote.last_price is None or quote.last_price <= 0:
            rejections.append("Verified market price is UNAVAILABLE. Never trade on missing prices.")
            return RiskAssessment(
                symbol=quote.symbol,
                approved=False,
                decision="NO_TRADE",
                rejection_reasons=rejections,
            )

        if quote.is_stale:
            rejections.append(f"Market data is STALE ({quote.stale_reason or 'timestamp outdated'}).")

        price = float(quote.last_price)

        # 3. No penny stocks
        if price < self.settings.min_share_price_inr:
            rejections.append(
                f"Price ₹{price:.2f} is below minimum ₹{self.settings.min_share_price_inr:.0f} (penny-stock safeguard)."
            )
        else:
            passed.append(f"Non-penny equity filter passed (₹{price:.2f} >= ₹{self.settings.min_share_price_inr:.0f}).")

        # 4. Liquidity check
        avg_vol = quote.avg_volume_20d or quote.volume or 0
        if avg_vol < self.settings.min_avg_daily_volume:
            rejections.append(
                f"Insufficient liquidity: 20D avg volume {avg_vol:,} < {self.settings.min_avg_daily_volume:,} shares."
            )
        else:
            passed.append(f"Liquidity adequate (20D avg volume {avg_vol:,} shares).")

        # 5. Volatility check
        if annualized_volatility_pct > self.settings.max_annualized_volatility * 100.0:
            rejections.append(
                f"Volatility too high ({annualized_volatility_pct:.1f}% annualized > {self.settings.max_annualized_volatility*100:.0f}% limit)."
            )
        else:
            passed.append(f"Volatility within limit ({annualized_volatility_pct:.1f}% annualized).")

        # 6. Daily loss limit
        if total_capital > 0 and daily_realised_loss <= -(total_capital * self.settings.max_daily_loss_pct):
            rejections.append(
                f"Daily loss limit reached (₹{abs(daily_realised_loss):.2f} >= {self.settings.max_daily_loss_pct*100:.0f}% of capital)."
            )

        # 7. Max simultaneous holdings (concentration check)
        if not already_held_symbol and current_holdings_count >= self.settings.max_simultaneous_holdings:
            rejections.append(
                f"Maximum simultaneous holdings ({self.settings.max_simultaneous_holdings}) already reached."
            )

        # 8. Stop-loss & Risk/Reward validation
        if stop_loss is None or stop_loss >= price or stop_loss <= 0:
            rejections.append("Valid stop-loss below entry price is mandatory before taking a trade.")
            risk_per_share = price * 0.04
        else:
            risk_per_share = price - stop_loss
            passed.append(f"Stop-loss defined at ₹{stop_loss:.2f} ({(risk_per_share/price)*100:.2f}% risk/share).")

        rr_ratio = None
        if target_1 is not None and target_1 > price and risk_per_share > 0:
            reward_per_share = target_1 - price
            rr_ratio = round(reward_per_share / risk_per_share, 2)
            if rr_ratio < self.settings.min_risk_reward_ratio:
                rejections.append(
                    f"Risk/Reward {rr_ratio:.2f} is below minimum {self.settings.min_risk_reward_ratio:.2f}."
                )
            else:
                passed.append(f"Risk/Reward ratio favorable at 1:{rr_ratio:.2f}.")
        else:
            rejections.append("Target 1 above entry price is required to compute risk/reward.")

        # 9. Capital, Cash Buffer, Whole-share Sizing & Transaction Charge Check
        max_exposure_inr = total_capital * self.settings.max_portfolio_exposure_pct
        remaining_exposure_room = max(0.0, max_exposure_inr - current_invested_value)
        max_single_pos_inr = total_capital * pos_pct
        # Leave small buffer for buy charges (~0.3%)
        affordable_cash_budget = min(available_cash * 0.99, remaining_exposure_room, max_single_pos_inr)

        if price > available_cash:
            rejections.append(
                f"Share price ₹{price:.2f} exceeds available cash ₹{available_cash:.2f} (whole shares only; fractional shares unsupported)."
            )
            qty = 0
        elif price > affordable_cash_budget:
            # Check if 1 share still fits within total available cash & doesn't breach 100% portfolio cap
            if available_cash >= price * 1.005 and remaining_exposure_room >= price * 0.8:
                # For small ₹1,000 starter wallets, allow 1 share only if within max_position_pct + ₹50 micro tolerance or explain
                if price > max_single_pos_inr:
                    rejections.append(
                        f"1 share (₹{price:.2f}) exceeds single-position cap ({pos_pct*100:.0f}% = ₹{max_single_pos_inr:.2f}) on ₹{total_capital:.2f} capital."
                    )
                    qty = 0
                else:
                    qty = 1
            else:
                rejections.append(
                    f"1 share (₹{price:.2f}) exceeds remaining exposure/position budget (₹{affordable_cash_budget:.2f})."
                )
                qty = 0
        else:
            # Position sizing by stop-loss risk budget
            risk_budget_inr = total_capital * risk_pct
            qty_by_risk = math.floor(risk_budget_inr / risk_per_share) if risk_per_share > 0 else 1
            qty_by_budget = math.floor(affordable_cash_budget / price)
            # Ensure at least 1 share if 1 share risk is within 2x risk_budget_inr for micro ₹1,000 capital
            if qty_by_risk == 0 and qty_by_budget >= 1 and risk_per_share <= risk_budget_inr * 1.5:
                qty = 1
                warnings.append(
                    f"Micro-capital adjustment: 1 share risk ₹{risk_per_share:.2f} slightly above target risk budget ₹{risk_budget_inr:.2f}."
                )
            else:
                qty = min(qty_by_risk, qty_by_budget)

        if qty <= 0 and not any("exceeds" in r for r in rejections):
            rejections.append(
                f"Calculated whole-share quantity is 0 under risk budget (₹{total_capital*risk_pct:.2f}) & stop-loss distance (₹{risk_per_share:.2f})."
            )

        gross_inv = round(qty * price, 2)
        buy_charges = calculate_delivery_charges("BUY", gross_inv, quote.exchange).total_charges if qty > 0 else 0.0
        sell_charges = calculate_delivery_charges("SELL", gross_inv, quote.exchange).total_charges if qty > 0 else 0.0
        roundtrip_charges = round(buy_charges + sell_charges, 2)

        if qty > 0 and (gross_inv + buy_charges) > available_cash:
            if qty > 1:
                qty -= 1
                gross_inv = round(qty * price, 2)
                buy_charges = calculate_delivery_charges("BUY", gross_inv, quote.exchange).total_charges
                sell_charges = calculate_delivery_charges("SELL", gross_inv, quote.exchange).total_charges
                roundtrip_charges = round(buy_charges + sell_charges, 2)
            else:
                rejections.append(
                    f"Total order cost ₹{gross_inv + buy_charges:.2f} (incl. ₹{buy_charges:.2f} charges) exceeds available cash ₹{available_cash:.2f}."
                )
                qty = 0

        max_loss = round(qty * risk_per_share + roundtrip_charges, 2) if qty > 0 else 0.0
        pot_profit = (
            round(qty * (target_1 - price) - roundtrip_charges, 2)
            if (qty > 0 and target_1 is not None and target_1 > price)
            else 0.0
        )

        if qty > 0 and pot_profit <= 0:
            warnings.append(
                f"Expected Target 1 gross profit is offset by delivery charges (₹{roundtrip_charges:.2f}, incl. DP sell fee); consider holding for Target 2 or larger position."
            )

        approved = len(rejections) == 0 and qty > 0
        decision = "APPROVED" if approved else "REJECTED"

        return RiskAssessment(
            symbol=quote.symbol,
            approved=approved,
            decision=decision,
            suggested_quantity=qty,
            estimated_investment_inr=gross_inv,
            estimated_buy_charges_inr=buy_charges,
            estimated_roundtrip_charges_inr=roundtrip_charges,
            max_planned_loss_inr=max_loss,
            potential_profit_t1_inr=pot_profit,
            risk_reward_ratio=rr_ratio,
            position_pct_of_capital=round((gross_inv / total_capital) * 100.0, 2) if total_capital > 0 else 0.0,
            checks_passed=passed,
            rejection_reasons=rejections,
            warnings=warnings,
        )
