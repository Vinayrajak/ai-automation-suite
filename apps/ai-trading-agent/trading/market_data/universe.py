"""Curated liquid Indian NSE/BSE equity universe & index definitions (no penny stocks, no F&O)."""

from __future__ import annotations

from pydantic import BaseModel


class StockMeta(BaseModel):
    symbol: str           # Yahoo/normalized symbol e.g. ITC.NS
    ticker: str           # Clean NSE/BSE ticker e.g. ITC
    exchange: str         # NSE or BSE
    company_name: str
    sector: str
    cap_category: str     # Large Cap | Mid Cap | ETF


INDIAN_INDICES: dict[str, dict[str, str]] = {
    "^NSEI": {"name": "NIFTY 50", "exchange": "NSE"},
    "^NSEBANK": {"name": "BANK NIFTY", "exchange": "NSE"},
    "^BSESN": {"name": "SENSEX", "exchange": "BSE"},
    "^NSMIDCP": {"name": "NIFTY NEXT 50 / MIDCAP PROXY", "exchange": "NSE"},
}

INDIAN_SECTOR_INDICES: dict[str, dict[str, str]] = {
    "^CNXIT": {"name": "NIFTY IT", "sector": "Information Technology"},
    "^CNXPHARMA": {"name": "NIFTY PHARMA", "sector": "Healthcare & Pharma"},
    "^CNXAUTO": {"name": "NIFTY AUTO", "sector": "Automobile"},
    "^CNXFMCG": {"name": "NIFTY FMCG", "sector": "FMCG"},
    "^CNXMETAL": {"name": "NIFTY METAL", "sector": "Metals & Mining"},
    "^CNXENERGY": {"name": "NIFTY ENERGY", "sector": "Energy & Power"},
    "^CNXPSUBANK": {"name": "NIFTY PSU BANK", "sector": "Banking & Finance"},
    "^CNXREALTY": {"name": "NIFTY REALTY", "sector": "Real Estate"},
}

# Curated liquid NSE universe: includes strong liquid bluechips/PSUs/banks under ₹1,000
# so a beginner with ₹1,000 capital has real investable whole-share candidates, plus flagship
# stocks (> ₹1,000) so the system demonstrates budget-aware filtering and educational analysis.
INDIAN_STOCK_UNIVERSE: list[StockMeta] = [
    StockMeta(symbol="ITC.NS", ticker="ITC", exchange="NSE", company_name="ITC Limited", sector="FMCG", cap_category="Large Cap"),
    StockMeta(symbol="SBIN.NS", ticker="SBIN", exchange="NSE", company_name="State Bank of India", sector="Banking & Finance", cap_category="Large Cap"),
    StockMeta(symbol="NTPC.NS", ticker="NTPC", exchange="NSE", company_name="NTPC Limited", sector="Energy & Power", cap_category="Large Cap"),
    StockMeta(symbol="POWERGRID.NS", ticker="POWERGRID", exchange="NSE", company_name="Power Grid Corporation of India", sector="Energy & Power", cap_category="Large Cap"),
    StockMeta(symbol="ONGC.NS", ticker="ONGC", exchange="NSE", company_name="Oil and Natural Gas Corporation", sector="Energy & Power", cap_category="Large Cap"),
    StockMeta(symbol="COALINDIA.NS", ticker="COALINDIA", exchange="NSE", company_name="Coal India Limited", sector="Metals & Mining", cap_category="Large Cap"),
    StockMeta(symbol="WIPRO.NS", ticker="WIPRO", exchange="NSE", company_name="Wipro Limited", sector="Information Technology", cap_category="Large Cap"),
    StockMeta(symbol="TATASTEEL.NS", ticker="TATASTEEL", exchange="NSE", company_name="Tata Steel Limited", sector="Metals & Mining", cap_category="Large Cap"),
    StockMeta(symbol="IOC.NS", ticker="IOC", exchange="NSE", company_name="Indian Oil Corporation", sector="Energy & Power", cap_category="Large Cap"),
    StockMeta(symbol="BPCL.NS", ticker="BPCL", exchange="NSE", company_name="Bharat Petroleum Corporation", sector="Energy & Power", cap_category="Large Cap"),
    StockMeta(symbol="BEL.NS", ticker="BEL", exchange="NSE", company_name="Bharat Electronics Limited", sector="Capital Goods & Defence", cap_category="Large Cap"),
    StockMeta(symbol="GAIL.NS", ticker="GAIL", exchange="NSE", company_name="GAIL (India) Limited", sector="Energy & Power", cap_category="Large Cap"),
    StockMeta(symbol="BANKBARODA.NS", ticker="BANKBARODA", exchange="NSE", company_name="Bank of Baroda", sector="Banking & Finance", cap_category="Large Cap"),
    StockMeta(symbol="PNB.NS", ticker="PNB", exchange="NSE", company_name="Punjab National Bank", sector="Banking & Finance", cap_category="Large Cap"),
    StockMeta(symbol="FEDERALBNK.NS", ticker="FEDERALBNK", exchange="NSE", company_name="The Federal Bank Limited", sector="Banking & Finance", cap_category="Mid Cap"),
    StockMeta(symbol="ASHOKLEY.NS", ticker="ASHOKLEY", exchange="NSE", company_name="Ashok Leyland Limited", sector="Automobile", cap_category="Mid Cap"),
    StockMeta(symbol="NHPC.NS", ticker="NHPC", exchange="NSE", company_name="NHPC Limited", sector="Energy & Power", cap_category="Mid Cap"),
    StockMeta(symbol="NIFTYBEES.NS", ticker="NIFTYBEES", exchange="NSE", company_name="Nippon India ETF Nifty 50 BeES", sector="Index ETF", cap_category="ETF"),
    StockMeta(symbol="JUNIORBEES.NS", ticker="JUNIORBEES", exchange="NSE", company_name="Nippon India ETF Nifty Next 50", sector="Index ETF", cap_category="ETF"),
    # Flagship large caps (typically > ₹1,000; included for market breadth & budget-explanation testing)
    StockMeta(symbol="RELIANCE.NS", ticker="RELIANCE", exchange="NSE", company_name="Reliance Industries Limited", sector="Energy & Power", cap_category="Large Cap"),
    StockMeta(symbol="TCS.NS", ticker="TCS", exchange="NSE", company_name="Tata Consultancy Services", sector="Information Technology", cap_category="Large Cap"),
    StockMeta(symbol="HDFCBANK.NS", ticker="HDFCBANK", exchange="NSE", company_name="HDFC Bank Limited", sector="Banking & Finance", cap_category="Large Cap"),
    StockMeta(symbol="INFY.NS", ticker="INFY", exchange="NSE", company_name="Infosys Limited", sector="Information Technology", cap_category="Large Cap"),
    StockMeta(symbol="ICICIBANK.NS", ticker="ICICIBANK", exchange="NSE", company_name="ICICI Bank Limited", sector="Banking & Finance", cap_category="Large Cap"),
    StockMeta(symbol="SUNPHARMA.NS", ticker="SUNPHARMA", exchange="NSE", company_name="Sun Pharmaceutical Industries", sector="Healthcare & Pharma", cap_category="Large Cap"),
]

UNIVERSE_BY_SYMBOL: dict[str, StockMeta] = {s.symbol: s for s in INDIAN_STOCK_UNIVERSE}


def normalize_indian_symbol(raw: str, default_exchange: str = "NSE") -> tuple[str, str, str]:
    """Normalize input like 'ITC', 'ITC.NS', 'NSE:ITC', '500325.BO' -> (yf_symbol, clean_ticker, exchange)."""
    s = raw.strip().upper()
    if s.startswith("^"):
        ex = "BSE" if "BSESN" in s else "NSE"
        return s, s, ex
    if ":" in s:
        prefix, ticker = s.split(":", 1)
        ex = "BSE" if prefix == "BSE" else "NSE"
        suffix = ".BO" if ex == "BSE" else ".NS"
        clean = ticker.replace(".NS", "").replace(".BO", "")
        return f"{clean}{suffix}", clean, ex
    if s.endswith(".BO"):
        return s, s[:-3], "BSE"
    if s.endswith(".NS"):
        return s, s[:-3], "NSE"
    ex = "BSE" if default_exchange.upper() == "BSE" else "NSE"
    suffix = ".BO" if ex == "BSE" else ".NS"
    return f"{s}{suffix}", s, ex
