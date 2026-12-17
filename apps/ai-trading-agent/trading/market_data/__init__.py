"""Centralized Indian Market Data Engine (NSE/BSE, IST, stale-data detection)."""

from trading.market_data.calendar import IndianMarketCalendar, MarketSessionStatus
from trading.market_data.engine import IndianMarketDataEngine
from trading.market_data.providers import (
    DataQuality,
    FundamentalSnapshot,
    IndexQuote,
    MarketBreadth,
    MarketQuote,
    NewsItem,
    YFinanceIndiaProvider,
)
from trading.market_data.universe import (
    INDIAN_INDICES,
    INDIAN_SECTOR_INDICES,
    INDIAN_STOCK_UNIVERSE,
    StockMeta,
    normalize_indian_symbol,
)

__all__ = [
    "DataQuality",
    "FundamentalSnapshot",
    "INDIAN_INDICES",
    "INDIAN_SECTOR_INDICES",
    "INDIAN_STOCK_UNIVERSE",
    "IndexQuote",
    "IndianMarketCalendar",
    "IndianMarketDataEngine",
    "MarketBreadth",
    "MarketQuote",
    "MarketSessionStatus",
    "NewsItem",
    "StockMeta",
    "YFinanceIndiaProvider",
    "normalize_indian_symbol",
]
