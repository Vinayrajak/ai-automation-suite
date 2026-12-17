"""CALL BUY & PUT BUY Options Analyzer with strict lot-size affordability and verified-chain guards."""

from __future__ import annotations

import math
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

from trading.config import IST, get_settings
from trading.market_data import DataQuality, IndianMarketDataEngine
from trading.options.contracts import OptionChainQuote, get_contract_spec, next_weekly_or_monthly_expiry
from trading.options.greeks import OptionGreeks, compute_black_scholes_greeks
from trading.risk_management import calculate_options_buy_charges
from trading.technical_analysis import analyze_technicals


class OptionRecommendation(BaseModel):
    trading_category: str  # CALL OPTION BUY | PUT OPTION BUY | NO TRADE
    underlying: str
    yf_symbol: str
    exchange: str
    option_type: str  # CE | PE
    is_actionable: bool
    verified_chain_connected: bool
    underlying_spot: float | None = None
    underlying_trend: str = "NEUTRAL"
    strike_price: float | None = None
    expiry_date: str | None = None
    lot_size: int = 0
    option_premium: float | None = None
    affordable_lots: int = 0
    total_premium_required_inr: float = 0.0
    estimated_charges_inr: float = 0.0
    total_capital_required_inr: float = 0.0
    max_premium_loss_inr: float = 0.0
    break_even_price: float | None = None
    stop_loss_premium: float | None = None
    target_1_premium: float | None = None
    target_2_premium: float | None = None
    risk_reward_ratio: float | None = None
    open_interest: int | None = None
    volume: int | None = None
    implied_volatility_pct: float | None = None
    bid_ask_spread_pct: float | None = None
    greeks: OptionGreeks | None = None
    profit_scenarios: list[str] = Field(default_factory=list)
    confidence_score: float = 0.0
    supporting_factors: list[str] = Field(default_factory=list)
    risks_and_rejections: list[str] = Field(default_factory=list)
    professional_analysis: str
    simple_explanation: str
    data_source: str
    data_quality: str
    data_timestamp_ist: str


def analyze_option_opportunity(
    underlying: str = "NIFTY",
    direction: Literal["CALL", "PUT"] = "CALL",
    available_cash: float = 1000.0,
    market_engine: IndianMarketDataEngine | None = None,
    verified_quote: OptionChainQuote | None = None,
    kill_switch_active: bool = False,
) -> OptionRecommendation:
    """Evaluate CALL BUY or PUT BUY strictly using real contract specs & verified chain data."""
    engine = market_engine or IndianMarketDataEngine()
    settings = get_settings()
    now_ist = datetime.now(IST)
    opt_type = "CE" if direction.upper() == "CALL" else "PE"
    expected_cat = "CALL OPTION BUY" if opt_type == "CE" else "PUT OPTION BUY"

    spec = get_contract_spec(underlying)
    if not spec:
        return OptionRecommendation(
            trading_category="NO TRADE",
            underlying=underlying.upper(),
            yf_symbol=underlying.upper(),
            exchange="NSE",
            option_type=opt_type,
            is_actionable=False,
            verified_chain_connected=False,
            risks_and_rejections=[f"No NSE/BSE F&O contract specification found for {underlying}."],
            professional_analysis=f"{underlying} is not a supported NSE/BSE F&O option underlying in our contract registry.",
            simple_explanation=f"{underlying} mein F&O options trading available/supported nahi hai.",
            data_source="NSE Contract Registry",
            data_quality=DataQuality.UNAVAILABLE.value,
            data_timestamp_ist=now_ist.isoformat(timespec="seconds"),
        )

    df_spot, spot_qual, spot_ts, _ = engine.get_ohlcv(spec.yf_symbol, period="6mo", interval="1d")
    spot_price = float(df_spot["Close"].iloc[-1]) if not df_spot.empty else None
    tech = analyze_technicals(spec.yf_symbol, df_spot) if not df_spot.empty else None

    if spot_price is None or spot_qual == DataQuality.UNAVAILABLE:
        return OptionRecommendation(
            trading_category="NO TRADE",
            underlying=spec.underlying,
            yf_symbol=spec.yf_symbol,
            exchange=spec.exchange,
            option_type=opt_type,
            is_actionable=False,
            verified_chain_connected=False,
            lot_size=spec.lot_size,
            risks_and_rejections=[f"Underlying spot price unavailable for {spec.underlying}."],
            professional_analysis=f"Cannot evaluate {expected_cat} because {spec.underlying} spot data is unavailable.",
            simple_explanation=f"{spec.underlying} ka verified price nahi mil raha, isliye option trade nahi kar sakte.",
            data_source="Yahoo Finance",
            data_quality=DataQuality.UNAVAILABLE.value,
            data_timestamp_ist=now_ist.isoformat(timespec="seconds"),
        )

    atm_strike = round(spot_price / spec.strike_step) * spec.strike_step
    est_expiry = next_weekly_or_monthly_expiry(now_ist.date(), spec.expiry_cycle)
    max_affordable_premium = round(max(0.0, (available_cash - 48.0) / spec.lot_size), 2)

    # Strict rule: Never fabricate live options-chain quotes if no authorized option-chain feed is connected
    if verified_quote is None:
        trend_str = tech.trend_label if tech else "NEUTRAL"
        return OptionRecommendation(
            trading_category="NO TRADE",
            underlying=spec.underlying,
            yf_symbol=spec.yf_symbol,
            exchange=spec.exchange,
            option_type=opt_type,
            is_actionable=False,
            verified_chain_connected=False,
            underlying_spot=round(spot_price, 2),
            underlying_trend=trend_str,
            strike_price=atm_strike,
            expiry_date=est_expiry,
            lot_size=spec.lot_size,
            affordable_lots=0,
            risks_and_rejections=[
                "Live NSE options-chain feed is NOT connected (Yahoo Finance has no NSE options; NSE blocks automated scraping).",
                f"Capital constraint check: With lot size {spec.lot_size}, ₹{available_cash:.2f} only affords premiums <= ₹{max_affordable_premium:.2f}/unit (ATM options typically cost far more).",
            ],
            professional_analysis=(
                f"[NO TRADE — {expected_cat} Unavailable/Unaffordable] Underlying {spec.underlying} spot ₹{spot_price:.2f} "
                f"(Trend: {trend_str}, ATM Strike ~{atm_strike}, Lot Size: {spec.lot_size}). "
                f"Without an authorized broker options-chain feed (Upstox/Zerodha/Angel One), live option premiums/OI/Greeks "
                f"cannot be fabricated. Moreover, on ₹{available_cash:.2f} capital and {spec.lot_size} lot size, "
                f"only premiums <= ₹{max_affordable_premium:.2f} fit."
            ),
            simple_explanation=(
                f"{spec.underlying} {expected_cat} abhi possible nahi hai: (1) Live NSE options-chain feed (Upstox/Zerodha) "
                f"abhi connected nahi hai aur AI nakli option prices nahi banata, (2) {spec.underlying} ka 1 lot = {spec.lot_size} qty hai, "
                f"toh ₹{available_cash:.0f} mein sirf ₹{max_affordable_premium:.2f} se sasta option hi aa sakta hai. "
                "Isliye AI Equity Intraday / Delivery check karega."
            ),
            data_source="NSE Contract Specs + Underlying Spot (No Live Option Chain)",
            data_quality=spot_qual.value,
            data_timestamp_ist=spot_ts or now_ist.isoformat(timespec="seconds"),
        )

    # Verified option-chain quote IS available -> perform full options-chain & Greeks validation!
    q = verified_quote
    prem = float(q.ltp_premium)
    lot_sz = q.lot_size or spec.lot_size
    exp_dt = date.fromisoformat(q.expiry_date)
    dte = max((exp_dt - now_ist.date()).days, 0) + 0.5
    iv = (q.implied_volatility_pct or 18.0) / 100.0
    greeks = compute_black_scholes_greeks(spot_price, q.strike_price, dte, iv, opt_type)

    spread_pct = None
    if q.bid_price and q.ask_price and q.ask_price >= q.bid_price and prem > 0:
        spread_pct = round(((q.ask_price - q.bid_price) / prem) * 100.0, 2)

    one_lot_prem = round(prem * lot_sz, 2)
    buy_ch_1 = calculate_options_buy_charges("BUY", one_lot_prem, spec.exchange).total_charges
    sell_ch_1 = calculate_options_buy_charges("SELL", one_lot_prem, spec.exchange).total_charges
    one_lot_total = round(one_lot_prem + buy_ch_1, 2)

    affordable_lots = math.floor(available_cash / one_lot_total) if one_lot_total > 0 else 0
    used_lots = min(affordable_lots, 2)  # beginner concentration cap
    total_prem = round(prem * lot_sz * used_lots, 2)
    round_ch = round(
        (calculate_options_buy_charges("BUY", total_prem, spec.exchange).total_charges
         + calculate_options_buy_charges("SELL", total_prem, spec.exchange).total_charges)
        if used_lots > 0 else (buy_ch_1 + sell_ch_1),
        2,
    )

    sl_prem = round(prem * 0.65, 2)
    t1_prem = round(prem * 1.55, 2)
    t2_prem = round(prem * 2.10, 2)
    risk_u = max(prem - sl_prem, 0.05)
    rr = round((t1_prem - prem) / risk_u, 2)
    breakeven = round(q.strike_price + prem, 2) if opt_type == "CE" else round(q.strike_price - prem, 2)
    max_loss = round(total_prem + round_ch, 2) if used_lots > 0 else round(one_lot_prem + buy_ch_1 + sell_ch_1, 2)

    supporting: list[str] = []
    rejections: list[str] = []

    if kill_switch_active or settings.global_kill_switch:
        rejections.append("Global trading kill switch is ACTIVE.")
    if q.is_stale:
        rejections.append("Option-chain quote is STALE.")
    if affordable_lots < 1:
        rejections.append(
            f"1 lot ({lot_sz} qty @ ₹{prem:.2f}) costs ₹{one_lot_total:.2f} (incl. ₹{buy_ch_1:.2f} charges), "
            f"which exceeds available cash ₹{available_cash:.2f}."
        )
    if q.open_interest < 10_000 or q.volume < 1_000:
        rejections.append(f"Low option liquidity (OI: {q.open_interest:,}, Vol: {q.volume:,}).")
    else:
        supporting.append(f"Healthy option liquidity (OI: {q.open_interest:,}, Vol: {q.volume:,}).")

    if spread_pct is not None and spread_pct > 3.5:
        rejections.append(f"Wide bid-ask spread ({spread_pct:.2f}% > 3.5%) hurts entry/exit.")
    if abs(greeks.delta) < 0.28:
        rejections.append(f"Low Delta ({greeks.delta}) indicates far-OTM lottery contract with poor win odds.")
    else:
        supporting.append(f"Healthy Delta ({greeks.delta}), Gamma ({greeks.gamma}), Theta ({greeks.theta_per_day}/day).")

    if abs(greeks.theta_per_day) > prem * 0.12 and dte <= 2:
        rejections.append(f"Severe near-expiry Theta decay (₹{abs(greeks.theta_per_day):.2f}/day on ₹{prem:.2f} premium).")

    # Trend validation: CALL requires genuinely bullish trend; PUT requires genuinely bearish trend (not a minor dip!)
    underlying_stance = tech.stance if tech else "NEUTRAL"
    underlying_trend = tech.trend_label if tech else "SIDEWAYS"
    if opt_type == "CE":
        if underlying_stance != "BULLISH" and (tech and tech.score < 58):
            rejections.append(f"Underlying {spec.underlying} trend is {underlying_trend} ({underlying_stance}, score {tech.score}/100) — does not justify CALL BUY.")
        else:
            supporting.append(f"Underlying {spec.underlying} bullish ({underlying_trend}, score {tech.score if tech else 'N/A'}/100).")
    else:
        # Strict PUT BUY check: avoid buying puts on a minor temporary decline inside an uptrend!
        if underlying_trend == "UPTREND" or (tech and tech.score > 45):
            rejections.append(
                f"Underlying {spec.underlying} is {underlying_trend} (score {tech.score if tech else 'N/A'}/100): "
                "temporary dip does not confirm sustained bearish breakdown for PUT BUY."
            )
        else:
            supporting.append(f"Underlying {spec.underlying} confirms sustained bearish breakdown ({underlying_trend}).")

    score = 55.0 + (15.0 if len(supporting) >= 2 else 0.0) - (len(rejections) * 12.0)
    score = round(max(0.0, min(100.0, score)), 1)
    can_trade = len(rejections) == 0 and used_lots >= 1
    cat = expected_cat if can_trade else "NO TRADE"

    scenarios = [
        f"Break-even at expiry: {spec.underlying} {'above' if opt_type=='CE' else 'below'} {breakeven}",
        f"At Target 1 (₹{t1_prem}): Estimated net profit ₹{round((t1_prem - prem) * lot_sz * max(used_lots,1) - round_ch, 2):+.2f}",
        f"Max possible loss (if option expires ₹0): ₹{max_loss:.2f} (100% of premium + charges)",
    ]

    if can_trade:
        pro = (
            f"[{cat}] {spec.underlying} {q.strike_price}{opt_type} (Exp {q.expiry_date}, Lot {lot_sz}) @ ₹{prem:.2f}. "
            f"Affordable lots: {used_lots}, Total premium ₹{total_prem:.2f}, Charges ₹{round_ch:.2f}, "
            f"Delta {greeks.delta}, Theta {greeks.theta_per_day}/day, IV {q.implied_volatility_pct}%, R:R 1:{rr}."
        )
        simple = (
            f"{spec.underlying} {q.strike_price} {opt_type} ({q.expiry_date} expiry) ₹{prem:.2f} par {used_lots} lot "
            f"(₹{total_prem:.2f} + ₹{round_ch:.2f} charges) budget mein fit hai. "
            f"Maximum loss fixed hai ₹{max_loss:.2f}, Stop-Loss ₹{sl_prem}, Target 1 ₹{t1_prem}."
        )
    else:
        pro = f"[NO TRADE — {expected_cat}] Rejected: {'; '.join(rejections)}"
        simple = f"{spec.underlying} {expected_cat} abhi reject kiya gaya: {rejections[0]}"

    return OptionRecommendation(
        trading_category=cat,
        underlying=spec.underlying,
        yf_symbol=spec.yf_symbol,
        exchange=spec.exchange,
        option_type=opt_type,
        is_actionable=can_trade,
        verified_chain_connected=True,
        underlying_spot=round(spot_price, 2),
        underlying_trend=underlying_trend,
        strike_price=q.strike_price,
        expiry_date=q.expiry_date,
        lot_size=lot_sz,
        option_premium=prem,
        affordable_lots=used_lots,
        total_premium_required_inr=total_prem,
        estimated_charges_inr=round_ch,
        total_capital_required_inr=round(total_prem + round_ch, 2),
        max_premium_loss_inr=max_loss,
        break_even_price=breakeven,
        stop_loss_premium=sl_prem,
        target_1_premium=t1_prem,
        target_2_premium=t2_prem,
        risk_reward_ratio=rr,
        open_interest=q.open_interest,
        volume=q.volume,
        implied_volatility_pct=q.implied_volatility_pct,
        bid_ask_spread_pct=spread_pct,
        greeks=greeks,
        profit_scenarios=scenarios,
        confidence_score=score,
        supporting_factors=supporting,
        risks_and_rejections=rejections,
        professional_analysis=pro,
        simple_explanation=simple,
        data_source=q.source,
        data_quality=DataQuality.DELAYED.value,
        data_timestamp_ist=q.data_timestamp_ist or now_ist.isoformat(timespec="seconds"),
    )
