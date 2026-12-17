"""Black-Scholes-Merton Greeks and Option Pricing helpers."""

from __future__ import annotations

import math

from pydantic import BaseModel
from scipy.stats import norm


class OptionGreeks(BaseModel):
    delta: float
    gamma: float
    theta_per_day: float
    vega_per_1pct_iv: float
    theoretical_price: float


def compute_black_scholes_greeks(
    spot: float,
    strike: float,
    days_to_expiry: float,
    volatility: float,
    option_type: str = "CE",
    risk_free_rate: float = 0.067,  # India 91-day T-bill / RBI repo proxy ~6.7%
) -> OptionGreeks:
    """Compute European Black-Scholes Greeks for NSE index/stock options."""
    t = max(days_to_expiry, 0.5) / 365.0
    sigma = max(volatility, 0.05)
    sqrt_t = math.sqrt(t)

    d1 = (math.log(max(spot, 1e-6) / max(strike, 1e-6)) + (risk_free_rate + 0.5 * sigma * sigma) * t) / (sigma * sqrt_t)
    d2 = d1 - sigma * sqrt_t

    pdf_d1 = norm.pdf(d1)
    is_call = option_type.upper() in ("CE", "CALL")

    if is_call:
        delta = norm.cdf(d1)
        price = spot * norm.cdf(d1) - strike * math.exp(-risk_free_rate * t) * norm.cdf(d2)
        theta_annual = (
            -(spot * pdf_d1 * sigma) / (2.0 * sqrt_t)
            - risk_free_rate * strike * math.exp(-risk_free_rate * t) * norm.cdf(d2)
        )
    else:
        delta = norm.cdf(d1) - 1.0
        price = strike * math.exp(-risk_free_rate * t) * norm.cdf(-d2) - spot * norm.cdf(-d1)
        theta_annual = (
            -(spot * pdf_d1 * sigma) / (2.0 * sqrt_t)
            + risk_free_rate * strike * math.exp(-risk_free_rate * t) * norm.cdf(-d2)
        )

    gamma = pdf_d1 / (spot * sigma * sqrt_t)
    vega = (spot * pdf_d1 * sqrt_t) / 100.0  # per 1% IV move

    return OptionGreeks(
        delta=round(float(delta), 4),
        gamma=round(float(gamma), 6),
        theta_per_day=round(float(theta_annual / 365.0), 2),
        vega_per_1pct_iv=round(float(vega), 2),
        theoretical_price=round(max(0.05, float(price)), 2),
    )
