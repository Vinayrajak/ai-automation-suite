"""Actual NSE Index & Stock Options Contract Specifications and Option-Chain Data Interfaces."""

from __future__ import annotations

from datetime import date, timedelta

from pydantic import BaseModel


class OptionContractSpec(BaseModel):
    underlying: str
    yf_symbol: str
    exchange: str
    lot_size: int
    strike_step: float
    expiry_cycle: str  # WEEKLY | MONTHLY


# Actual NSE F&O contract specifications (post-Nov 2024 SEBI lot-size revision)
NSE_OPTION_CONTRACTS: dict[str, OptionContractSpec] = {
    "NIFTY": OptionContractSpec(underlying="NIFTY", yf_symbol="^NSEI", exchange="NSE", lot_size=75, strike_step=50.0, expiry_cycle="WEEKLY"),
    "BANKNIFTY": OptionContractSpec(underlying="BANKNIFTY", yf_symbol="^NSEBANK", exchange="NSE", lot_size=30, strike_step=100.0, expiry_cycle="MONTHLY"),
    "FINNIFTY": OptionContractSpec(underlying="FINNIFTY", yf_symbol="^CNXFIN", exchange="NSE", lot_size=65, strike_step=50.0, expiry_cycle="MONTHLY"),
    "MIDCPNIFTY": OptionContractSpec(underlying="MIDCPNIFTY", yf_symbol="^NSMIDCP", exchange="NSE", lot_size=120, strike_step=25.0, expiry_cycle="MONTHLY"),
    "SENSEX": OptionContractSpec(underlying="SENSEX", yf_symbol="^BSESN", exchange="BSE", lot_size=20, strike_step=100.0, expiry_cycle="WEEKLY"),
    "ITC": OptionContractSpec(underlying="ITC", yf_symbol="ITC.NS", exchange="NSE", lot_size=1600, strike_step=5.0, expiry_cycle="MONTHLY"),
    "SBIN": OptionContractSpec(underlying="SBIN", yf_symbol="SBIN.NS", exchange="NSE", lot_size=750, strike_step=10.0, expiry_cycle="MONTHLY"),
    "RELIANCE": OptionContractSpec(underlying="RELIANCE", yf_symbol="RELIANCE.NS", exchange="NSE", lot_size=500, strike_step=20.0, expiry_cycle="MONTHLY"),
    "TCS": OptionContractSpec(underlying="TCS", yf_symbol="TCS.NS", exchange="NSE", lot_size=175, strike_step=50.0, expiry_cycle="MONTHLY"),
    "HDFCBANK": OptionContractSpec(underlying="HDFCBANK", yf_symbol="HDFCBANK.NS", exchange="NSE", lot_size=550, strike_step=20.0, expiry_cycle="MONTHLY"),
    "INFY": OptionContractSpec(underlying="INFY", yf_symbol="INFY.NS", exchange="NSE", lot_size=400, strike_step=20.0, expiry_cycle="MONTHLY"),
    "ICICIBANK": OptionContractSpec(underlying="ICICIBANK", yf_symbol="ICICIBANK.NS", exchange="NSE", lot_size=700, strike_step=20.0, expiry_cycle="MONTHLY"),
    "WIPRO": OptionContractSpec(underlying="WIPRO", yf_symbol="WIPRO.NS", exchange="NSE", lot_size=3000, strike_step=5.0, expiry_cycle="MONTHLY"),
    "BEL": OptionContractSpec(underlying="BEL", yf_symbol="BEL.NS", exchange="NSE", lot_size=2850, strike_step=5.0, expiry_cycle="MONTHLY"),
    "NTPC": OptionContractSpec(underlying="NTPC", yf_symbol="NTPC.NS", exchange="NSE", lot_size=1500, strike_step=5.0, expiry_cycle="MONTHLY"),
    "ONGC": OptionContractSpec(underlying="ONGC", yf_symbol="ONGC.NS", exchange="NSE", lot_size=2250, strike_step=5.0, expiry_cycle="MONTHLY"),
    "TATASTEEL": OptionContractSpec(underlying="TATASTEEL", yf_symbol="TATASTEEL.NS", exchange="NSE", lot_size=5500, strike_step=2.5, expiry_cycle="MONTHLY"),
}


class OptionChainQuote(BaseModel):
    """Verified option contract quote from an authorized options-chain source."""

    underlying: str
    option_type: str  # CE | PE
    strike_price: float
    expiry_date: str  # YYYY-MM-DD
    lot_size: int
    ltp_premium: float
    bid_price: float | None = None
    ask_price: float | None = None
    open_interest: int = 0
    volume: int = 0
    implied_volatility_pct: float | None = None
    source: str = "Verified Option Chain"
    data_timestamp_ist: str = ""
    is_stale: bool = False


def get_contract_spec(symbol_or_underlying: str) -> OptionContractSpec | None:
    clean = symbol_or_underlying.strip().upper().replace(".NS", "").replace(".BO", "")
    alias = {"^NSEI": "NIFTY", "^NSEBANK": "BANKNIFTY", "^BSESN": "SENSEX", "^NSMIDCP": "MIDCPNIFTY"}
    key = alias.get(clean, clean)
    return NSE_OPTION_CONTRACTS.get(key)


def next_weekly_or_monthly_expiry(ref_date: date | None = None, cycle: str = "WEEKLY") -> str:
    d = ref_date or date.today()
    if cycle == "WEEKLY":
        # Thursday weekly expiry
        days_ahead = (3 - d.weekday()) % 7
        if days_ahead == 0:
            days_ahead = 7
        return (d + timedelta(days=days_ahead)).isoformat()
    # Last Thursday of current or next month
    next_month = (d.replace(day=28) + timedelta(days=4)).replace(day=1)
    last_day = next_month - timedelta(days=1)
    while last_day.weekday() != 3:
        last_day -= timedelta(days=1)
    if last_day <= d:
        nm2 = (next_month.replace(day=28) + timedelta(days=4)).replace(day=1)
        last_day = nm2 - timedelta(days=1)
        while last_day.weekday() != 3:
            last_day -= timedelta(days=1)
    return last_day.isoformat()
