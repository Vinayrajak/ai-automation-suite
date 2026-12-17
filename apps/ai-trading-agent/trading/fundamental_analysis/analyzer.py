"""Fundamental evaluation for Indian equities without fabricating missing metrics."""

from __future__ import annotations

from pydantic import BaseModel, Field

from trading.market_data.providers import FundamentalSnapshot


class FundamentalReport(BaseModel):
    symbol: str
    company_name: str
    stance: str            # STRONG | FAIR | WEAK | INSUFFICIENT_DATA
    score: float           # 0 to 100
    data_completeness_pct: float
    snapshot: FundamentalSnapshot
    strengths: list[str] = Field(default_factory=list)
    concerns: list[str] = Field(default_factory=list)
    summary: str


def analyze_fundamentals(snap: FundamentalSnapshot) -> FundamentalReport:
    key_metrics = [
        snap.pe_ratio,
        snap.pb_ratio,
        snap.eps_ttm,
        snap.roe_pct,
        snap.debt_to_equity,
        snap.revenue_growth_pct,
        snap.earnings_growth_pct,
        snap.profit_margin_pct,
        snap.operating_cash_flow_inr,
    ]
    available = sum(1 for m in key_metrics if m is not None)
    completeness = round((available / len(key_metrics)) * 100.0, 1)

    if available == 0:
        return FundamentalReport(
            symbol=snap.symbol,
            company_name=snap.company_name,
            stance="INSUFFICIENT_DATA",
            score=50.0,
            data_completeness_pct=0.0,
            snapshot=snap,
            concerns=["No fundamental metrics were returned by the data provider; ETF or missing disclosures."],
            summary=f"Fundamental data is unavailable for {snap.company_name} ({snap.symbol}).",
        )

    score = 50.0
    strengths: list[str] = []
    concerns: list[str] = []

    if snap.roe_pct is not None:
        if snap.roe_pct >= 15.0:
            score += 12
            strengths.append(f"Healthy ROE of {snap.roe_pct:.1f}% indicates efficient shareholder capital usage.")
        elif snap.roe_pct >= 10.0:
            score += 5
            strengths.append(f"Moderate ROE of {snap.roe_pct:.1f}%.")
        else:
            score -= 8
            concerns.append(f"Low ROE of {snap.roe_pct:.1f}% (< 10%).")

    if snap.debt_to_equity is not None:
        # yfinance often reports D/E as percentage (e.g. 45.0 meaning 0.45x)
        de_ratio = snap.debt_to_equity / 100.0 if snap.debt_to_equity > 10 else snap.debt_to_equity
        if de_ratio <= 0.5:
            score += 10
            strengths.append(f"Low leverage (Debt/Equity ~{de_ratio:.2f}x) reduces balance-sheet risk.")
        elif de_ratio <= 1.2:
            score += 3
        else:
            score -= 12
            concerns.append(f"High Debt/Equity (~{de_ratio:.2f}x) increases interest-rate and downturn risk.")

    if snap.pe_ratio is not None:
        if 5 <= snap.pe_ratio <= 25:
            score += 8
            strengths.append(f"Reasonable P/E valuation at {snap.pe_ratio:.1f}x.")
        elif snap.pe_ratio > 45:
            score -= 8
            concerns.append(f"Expensive P/E valuation at {snap.pe_ratio:.1f}x leaves little margin of safety.")
        elif snap.pe_ratio <= 0:
            score -= 15
            concerns.append("Negative or zero P/E indicates weak or negative earnings.")

    if snap.revenue_growth_pct is not None:
        if snap.revenue_growth_pct >= 10.0:
            score += 8
            strengths.append(f"Revenue growing at {snap.revenue_growth_pct:.1f}% YoY.")
        elif snap.revenue_growth_pct < 0:
            score -= 7
            concerns.append(f"Revenue contracted by {snap.revenue_growth_pct:.1f}% YoY.")

    if snap.earnings_growth_pct is not None:
        if snap.earnings_growth_pct >= 12.0:
            score += 8
            strengths.append(f"Strong profit/earnings growth of {snap.earnings_growth_pct:.1f}% YoY.")
        elif snap.earnings_growth_pct < 0:
            score -= 8
            concerns.append(f"Earnings declined by {snap.earnings_growth_pct:.1f}% YoY.")

    if snap.operating_cash_flow_inr is not None:
        if snap.operating_cash_flow_inr > 0:
            score += 6
            strengths.append("Positive operating cash flow confirms earnings quality.")
        else:
            score -= 10
            concerns.append("Negative operating cash flow.")

    if snap.profit_margin_pct is not None and snap.profit_margin_pct >= 12.0:
        score += 4
        strengths.append(f"Solid net profit margin of {snap.profit_margin_pct:.1f}%.")

    if snap.dividend_yield_pct is not None and snap.dividend_yield_pct >= 2.0:
        score += 3
        strengths.append(f"Consistent dividend yield ({snap.dividend_yield_pct:.2f}%).")

    if snap.missing_fields:
        concerns.append(f"Missing fields from feed (not fabricated): {', '.join(snap.missing_fields[:4])}.")

    score = round(max(0.0, min(100.0, score)), 1)
    if score >= 65:
        stance = "STRONG"
    elif score >= 45:
        stance = "FAIR"
    else:
        stance = "WEAK"

    summary = (
        f"{snap.company_name} ({snap.symbol}): Fundamental score {score}/100 ({stance}), "
        f"data completeness {completeness}%."
    )

    return FundamentalReport(
        symbol=snap.symbol,
        company_name=snap.company_name,
        stance=stance,
        score=score,
        data_completeness_pct=completeness,
        snapshot=snap,
        strengths=strengths,
        concerns=concerns,
        summary=summary,
    )
