"""Exact Indian Cash Equity Delivery, Equity Intraday, and Options Buy statutory charges calculator."""

from __future__ import annotations

from pydantic import BaseModel

from trading.config import IndianDeliveryCharges, IndianIntradayCharges, IndianOptionsCharges


class DeliveryCostBreakdown(BaseModel):
    side: str
    exchange: str
    category: str = "EQUITY_DELIVERY"
    gross_value: float
    brokerage: float
    stt: float
    exchange_txn_charge: float
    sebi_fee: float
    ipft_fee: float
    stamp_duty: float
    gst: float
    dp_charge: float
    total_charges: float
    net_cash_impact: float  # BUY: gross + total_charges; SELL: gross - total_charges


def _build_cost_breakdown(
    *,
    side: str,
    exchange: str,
    category: str,
    gross_value: float,
    brokerage: float,
    stt_buy_rate: float,
    stt_sell_rate: float,
    ex_rate: float,
    sebi_rate: float,
    ipft_rate: float,
    stamp_buy_rate: float,
    gst_rate: float,
    dp_sell_charge: float,
) -> DeliveryCostBreakdown:
    side_u = side.upper()
    ex_u = exchange.upper()
    if gross_value <= 0:
        return DeliveryCostBreakdown(
            side=side_u,
            exchange=ex_u,
            category=category,
            gross_value=0.0,
            brokerage=0.0,
            stt=0.0,
            exchange_txn_charge=0.0,
            sebi_fee=0.0,
            ipft_fee=0.0,
            stamp_duty=0.0,
            gst=0.0,
            dp_charge=0.0,
            total_charges=0.0,
            net_cash_impact=0.0,
        )

    stt_rate = stt_buy_rate if side_u == "BUY" else stt_sell_rate
    stt = round(gross_value * stt_rate, 2)
    exchange_txn = round(gross_value * ex_rate, 4)
    sebi_fee = round(gross_value * sebi_rate, 4)
    ipft_fee = round(gross_value * ipft_rate, 4) if ex_u == "NSE" else 0.0
    stamp_duty = round(gross_value * stamp_buy_rate, 2) if side_u == "BUY" else 0.0

    taxable = brokerage + exchange_txn + sebi_fee + ipft_fee
    gst = round(taxable * gst_rate, 4)
    dp_charge = round(dp_sell_charge, 2) if side_u == "SELL" else 0.0

    total = round(brokerage + stt + exchange_txn + sebi_fee + ipft_fee + stamp_duty + gst + dp_charge, 2)
    net_impact = round(gross_value + total, 2) if side_u == "BUY" else round(gross_value - total, 2)

    return DeliveryCostBreakdown(
        side=side_u,
        exchange=ex_u,
        category=category,
        gross_value=round(gross_value, 2),
        brokerage=round(brokerage, 2),
        stt=stt,
        exchange_txn_charge=round(exchange_txn, 2),
        sebi_fee=round(sebi_fee, 2),
        ipft_fee=round(ipft_fee, 2),
        stamp_duty=stamp_duty,
        gst=round(gst, 2),
        dp_charge=dp_charge,
        total_charges=total,
        net_cash_impact=net_impact,
    )


def calculate_delivery_charges(
    side: str,
    gross_value: float,
    exchange: str = "NSE",
    brokerage_rate: float = 0.0,
    include_dp_on_sell: bool = True,
) -> DeliveryCostBreakdown:
    """Compute Indian cash equity delivery statutory charges in INR."""
    ex_u = exchange.upper()
    ex_rate = (
        IndianDeliveryCharges.BSE_EXCHANGE_TXN_RATE
        if ex_u == "BSE"
        else IndianDeliveryCharges.NSE_EXCHANGE_TXN_RATE
    )
    return _build_cost_breakdown(
        side=side,
        exchange=ex_u,
        category="EQUITY_DELIVERY",
        gross_value=gross_value,
        brokerage=gross_value * brokerage_rate if gross_value > 0 else 0.0,
        stt_buy_rate=IndianDeliveryCharges.STT_RATE_DELIVERY,
        stt_sell_rate=IndianDeliveryCharges.STT_RATE_DELIVERY,
        ex_rate=ex_rate,
        sebi_rate=IndianDeliveryCharges.SEBI_FEE_RATE,
        ipft_rate=IndianDeliveryCharges.IPFT_NSE_RATE,
        stamp_buy_rate=IndianDeliveryCharges.STAMP_DUTY_BUY_RATE,
        gst_rate=IndianDeliveryCharges.GST_RATE,
        dp_sell_charge=IndianDeliveryCharges.DEFAULT_DP_SELL_CHARGE if include_dp_on_sell else 0.0,
    )


def calculate_intraday_charges(
    side: str,
    gross_value: float,
    exchange: str = "NSE",
    brokerage_pct: float = IndianIntradayCharges.BROKERAGE_PCT,
    brokerage_cap: float = IndianIntradayCharges.BROKERAGE_CAP_INR,
) -> DeliveryCostBreakdown:
    """Compute Indian cash equity intraday statutory charges (no DP debit charge)."""
    ex_u = exchange.upper()
    ex_rate = (
        IndianIntradayCharges.BSE_EXCHANGE_TXN_RATE
        if ex_u == "BSE"
        else IndianIntradayCharges.NSE_EXCHANGE_TXN_RATE
    )
    brokerage = min(brokerage_cap, gross_value * brokerage_pct) if gross_value > 0 else 0.0
    return _build_cost_breakdown(
        side=side,
        exchange=ex_u,
        category="EQUITY_INTRADAY",
        gross_value=gross_value,
        brokerage=brokerage,
        stt_buy_rate=0.0,
        stt_sell_rate=IndianIntradayCharges.STT_RATE_SELL,
        ex_rate=ex_rate,
        sebi_rate=IndianIntradayCharges.SEBI_FEE_RATE,
        ipft_rate=IndianIntradayCharges.IPFT_NSE_RATE,
        stamp_buy_rate=IndianIntradayCharges.STAMP_DUTY_BUY_RATE,
        gst_rate=IndianIntradayCharges.GST_RATE,
        dp_sell_charge=0.0,
    )


def calculate_options_buy_charges(
    side: str,
    gross_premium: float,
    exchange: str = "NSE",
    flat_brokerage: float = IndianOptionsCharges.BROKERAGE_FLAT_INR,
) -> DeliveryCostBreakdown:
    """Compute Indian exchange-traded Options BUY/exit statutory charges."""
    ex_u = exchange.upper()
    ex_rate = (
        IndianOptionsCharges.BSE_EXCHANGE_TXN_RATE
        if ex_u == "BSE"
        else IndianOptionsCharges.NSE_EXCHANGE_TXN_RATE
    )
    return _build_cost_breakdown(
        side=side,
        exchange=ex_u,
        category="OPTION_BUY",
        gross_value=gross_premium,
        brokerage=flat_brokerage if gross_premium > 0 else 0.0,
        stt_buy_rate=0.0,
        stt_sell_rate=IndianOptionsCharges.STT_RATE_SELL,
        ex_rate=ex_rate,
        sebi_rate=IndianOptionsCharges.SEBI_FEE_RATE,
        ipft_rate=IndianOptionsCharges.IPFT_NSE_RATE,
        stamp_buy_rate=IndianOptionsCharges.STAMP_DUTY_BUY_RATE,
        gst_rate=IndianOptionsCharges.GST_RATE,
        dp_sell_charge=0.0,
    )
