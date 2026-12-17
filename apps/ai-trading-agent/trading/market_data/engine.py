"""Centralized Indian Market Data Engine with TTL cache, indices, breadth, and DB snapshot logging."""

from __future__ import annotations

import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from typing import Any

import pandas as pd

from trading.config import IST
from trading.database import MarketSnapshotRecord, SessionLocal
from trading.market_data.calendar import IndianMarketCalendar, MarketSessionStatus
from trading.market_data.providers import (
    AuthorizedIndianDataFeedStatus,
    DataQuality,
    FundamentalSnapshot,
    IndexQuote,
    MarketBreadth,
    MarketQuote,
    NewsItem,
    YFinanceIndiaProvider,
    get_authorized_feed_statuses,
)
from trading.market_data.universe import (
    INDIAN_INDICES,
    INDIAN_SECTOR_INDICES,
    INDIAN_STOCK_UNIVERSE,
    normalize_indian_symbol,
)


class _TTLCache:
    def __init__(self, default_ttl: int = 60) -> None:
        self._ttl = default_ttl
        self._store: dict[str, tuple[float, Any]] = {}
        self._lock = threading.Lock()

    def get(self, key: str) -> Any | None:
        with self._lock:
            entry = self._store.get(key)
            if not entry:
                return None
            expires_at, val = entry
            if time.monotonic() > expires_at:
                del self._store[key]
                return None
            return val

    def set(self, key: str, value: Any, ttl: int | None = None) -> None:
        with self._lock:
            self._store[key] = (time.monotonic() + (ttl or self._ttl), value)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()


class IndianMarketDataEngine:
    """Single source of truth for NSE/BSE prices, indices, sector trends, breadth, fundamentals & news."""

    def __init__(self, cache_ttl_seconds: int = 120) -> None:
        self.calendar = IndianMarketCalendar()
        self.provider = YFinanceIndiaProvider(calendar=self.calendar)
        self._cache = _TTLCache(default_ttl=cache_ttl_seconds)

    def get_session_status(self) -> MarketSessionStatus:
        return self.calendar.get_session_status()

    def get_feed_statuses(self) -> list[AuthorizedIndianDataFeedStatus]:
        return get_authorized_feed_statuses()

    def get_quote(self, symbol: str, force_refresh: bool = False, persist_snapshot: bool = False) -> MarketQuote:
        sym, _, _ = normalize_indian_symbol(symbol)
        cache_key = f"quote:{sym}"
        if not force_refresh:
            cached = self._cache.get(cache_key)
            if cached is not None:
                return cached
        quote = self.provider.fetch_quote(sym)
        if quote.data_quality != DataQuality.UNAVAILABLE:
            self._cache.set(cache_key, quote)
            if persist_snapshot and quote.last_price is not None:
                self._persist_snapshot(quote)
        return quote

    def _persist_snapshot(self, quote: MarketQuote) -> None:
        try:
            with SessionLocal() as db:
                db.add(
                    MarketSnapshotRecord(
                        symbol=quote.symbol,
                        exchange=quote.exchange,
                        source=quote.source,
                        data_quality=quote.data_quality.value,
                        last_price=quote.last_price or 0.0,
                        data_timestamp=quote.data_timestamp_ist or quote.fetched_at_ist,
                    )
                )
                db.commit()
        except Exception:
            pass

    def get_ohlcv(
        self, symbol: str, period: str = "1y", interval: str = "1d", force_refresh: bool = False
    ) -> tuple[pd.DataFrame, DataQuality, str | None, str | None]:
        sym, _, _ = normalize_indian_symbol(symbol)
        cache_key = f"ohlcv:{sym}:{period}:{interval}"
        if not force_refresh:
            cached = self._cache.get(cache_key)
            if cached is not None:
                return cached
        res = self.provider.fetch_ohlcv(sym, period=period, interval=interval)
        if not res[0].empty:
            self._cache.set(cache_key, res, ttl=300)
        return res

    def get_fundamentals(self, symbol: str, force_refresh: bool = False) -> FundamentalSnapshot:
        sym, _, _ = normalize_indian_symbol(symbol)
        cache_key = f"fund:{sym}"
        if not force_refresh:
            cached = self._cache.get(cache_key)
            if cached is not None:
                return cached
        snap = self.provider.fetch_fundamentals(sym)
        self._cache.set(cache_key, snap, ttl=900)
        return snap

    def get_news(self, symbol: str, limit: int = 8) -> list[NewsItem]:
        sym, _, _ = normalize_indian_symbol(symbol)
        cache_key = f"news:{sym}:{limit}"
        cached = self._cache.get(cache_key)
        if cached is not None:
            return cached
        items = self.provider.fetch_news(sym, limit=limit)
        self._cache.set(cache_key, items, ttl=300)
        return items

    def get_market_indices(self, include_sectors: bool = True) -> dict[str, list[IndexQuote]]:
        cache_key = f"indices:{include_sectors}"
        cached = self._cache.get(cache_key)
        if cached is not None:
            return cached

        def _fetch_idx(sym: str, meta: dict[str, str]) -> IndexQuote:
            df, qual, ts_iso, _ = self.get_ohlcv(sym, period="10d", interval="1d")
            if df.empty:
                return IndexQuote(
                    symbol=sym,
                    name=meta["name"],
                    exchange=meta.get("exchange", "NSE"),
                    source=self.provider.SOURCE_NAME,
                    data_quality=DataQuality.UNAVAILABLE,
                    is_stale=True,
                )
            last_close = float(df["Close"].iloc[-1])
            prev_close = float(df["Close"].iloc[-2]) if len(df) >= 2 else float(df["Open"].iloc[-1])
            chg = round(last_close - prev_close, 2)
            chg_pct = round((chg / prev_close) * 100, 2) if prev_close else None
            return IndexQuote(
                symbol=sym,
                name=meta["name"],
                exchange=meta.get("exchange", "NSE"),
                source=self.provider.SOURCE_NAME,
                data_quality=qual,
                is_stale=(qual in (DataQuality.STALE, DataQuality.UNAVAILABLE)),
                data_timestamp_ist=ts_iso,
                last_price=round(last_close, 2),
                prev_close=round(prev_close, 2),
                change=chg,
                change_pct=chg_pct,
            )

        benchmark_quotes = [_fetch_idx(s, m) for s, m in INDIAN_INDICES.items()]
        sector_quotes: list[IndexQuote] = []
        if include_sectors:
            sector_quotes = [_fetch_idx(s, m) for s, m in INDIAN_SECTOR_INDICES.items()]

        result = {"benchmarks": benchmark_quotes, "sectors": sector_quotes}
        self._cache.set(cache_key, result, ttl=120)
        return result

    def get_market_breadth(self, symbols: list[str] | None = None) -> MarketBreadth:
        target_symbols = symbols or [s.symbol for s in INDIAN_STOCK_UNIVERSE]
        quotes = self.get_batch_quotes(target_symbols)
        adv = dec = unch = unavail = 0
        for q in quotes:
            if q.data_quality == DataQuality.UNAVAILABLE or q.change_pct is None:
                unavail += 1
            elif q.change_pct > 0.05:
                adv += 1
            elif q.change_pct < -0.05:
                dec += 1
            else:
                unch += 1

        ratio = round(adv / dec, 2) if dec > 0 else (float(adv) if adv > 0 else None)
        if adv > dec * 1.4:
            label = "Bullish Breadth (Broad Buying)"
        elif dec > adv * 1.4:
            label = "Bearish Breadth (Broad Selling)"
        else:
            label = "Mixed / Consolidating Breadth"

        return MarketBreadth(
            advances=adv,
            declines=dec,
            unchanged=unch,
            unavailable=unavail,
            advance_decline_ratio=ratio,
            breadth_label=label,
            universe_size=len(target_symbols),
            timestamp_ist=datetime.now(IST).isoformat(timespec="seconds"),
        )

    def get_batch_quotes(self, symbols: list[str], max_workers: int = 6) -> list[MarketQuote]:
        with ThreadPoolExecutor(max_workers=max_workers) as pool:
            return list(pool.map(self.get_quote, symbols))
