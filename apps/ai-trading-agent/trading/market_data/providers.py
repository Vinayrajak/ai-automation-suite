"""Market data schemas, YFinance India provider, and authorized Indian broker feed stubs."""

from __future__ import annotations

import logging
from datetime import datetime
from enum import Enum
from typing import Any

import pandas as pd
import yfinance as yf
from pydantic import BaseModel, Field

from trading.config import IST, get_settings
from trading.market_data.calendar import IndianMarketCalendar
from trading.market_data.universe import UNIVERSE_BY_SYMBOL, normalize_indian_symbol

logger = logging.getLogger(__name__)


class DataQuality(str, Enum):
    LIVE = "LIVE"
    DELAYED = "DELAYED"
    HISTORICAL_EOD = "HISTORICAL_EOD"
    STALE = "STALE"
    UNAVAILABLE = "UNAVAILABLE"


class MarketQuote(BaseModel):
    symbol: str
    ticker: str
    exchange: str
    company_name: str
    sector: str
    source: str
    data_quality: DataQuality
    is_stale: bool = False
    stale_reason: str | None = None
    data_timestamp_ist: str | None = None
    fetched_at_ist: str
    last_price: float | None = None
    prev_close: float | None = None
    change: float | None = None
    change_pct: float | None = None
    open_price: float | None = None
    day_high: float | None = None
    day_low: float | None = None
    volume: int | None = None
    avg_volume_20d: int | None = None
    high_52w: float | None = None
    low_52w: float | None = None
    currency: str = "INR"


class IndexQuote(BaseModel):
    symbol: str
    name: str
    exchange: str
    source: str
    data_quality: DataQuality
    is_stale: bool = False
    data_timestamp_ist: str | None = None
    last_price: float | None = None
    prev_close: float | None = None
    change: float | None = None
    change_pct: float | None = None


class MarketBreadth(BaseModel):
    advances: int
    declines: int
    unchanged: int
    unavailable: int
    advance_decline_ratio: float | None = None
    breadth_label: str
    universe_size: int
    timestamp_ist: str


class FundamentalSnapshot(BaseModel):
    symbol: str
    company_name: str
    sector: str | None = None
    industry: str | None = None
    market_cap_inr: float | None = None
    pe_ratio: float | None = None
    pb_ratio: float | None = None
    eps_ttm: float | None = None
    roe_pct: float | None = None
    roce_approx_pct: float | None = None
    debt_to_equity: float | None = None
    revenue_growth_pct: float | None = None
    earnings_growth_pct: float | None = None
    profit_margin_pct: float | None = None
    free_cash_flow_inr: float | None = None
    operating_cash_flow_inr: float | None = None
    dividend_yield_pct: float | None = None
    next_earnings_date: str | None = None
    recent_dividends: list[dict[str, Any]] = Field(default_factory=list)
    data_source: str = "yfinance (Yahoo Finance)"
    fetched_at_ist: str
    missing_fields: list[str] = Field(default_factory=list)


class NewsItem(BaseModel):
    title: str
    publisher: str
    published_at_ist: str | None = None
    link: str = ""
    summary: str = ""
    source: str = "yfinance"


def _to_ist_iso(ts: Any) -> str | None:
    if ts is None:
        return None
    try:
        t = pd.Timestamp(ts)
        if t.tzinfo is None:
            t = t.tz_localize(IST)
        else:
            t = t.tz_convert(IST)
        return t.to_pydatetime().isoformat(timespec="seconds")
    except Exception:
        return None


def _safe_float(val: Any) -> float | None:
    if val is None:
        return None
    try:
        f = float(val)
        if pd.isna(f):
            return None
        return f
    except Exception:
        return None


def _safe_int(val: Any) -> int | None:
    f = _safe_float(val)
    return int(f) if f is not None else None


class YFinanceIndiaProvider:
    """Supplementary / research-grade NSE & BSE data provider backed by yfinance."""

    SOURCE_NAME = "Yahoo Finance (yfinance - Delayed/EOD Research Feed)"

    def __init__(self, calendar: IndianMarketCalendar | None = None) -> None:
        self.calendar = calendar or IndianMarketCalendar()
        self.settings = get_settings()

    def _assess_staleness(
        self, data_ts: pd.Timestamp | None, now_ist: datetime
    ) -> tuple[DataQuality, bool, str | None]:
        if data_ts is None:
            return DataQuality.UNAVAILABLE, True, "No market timestamp available"

        ts_ist = data_ts.tz_localize(IST) if data_ts.tzinfo is None else data_ts.tz_convert(IST)
        session = self.calendar.get_session_status(now_ist)
        age_seconds = (now_ist - ts_ist.to_pydatetime()).total_seconds()

        if session.is_market_open:
            if age_seconds > self.settings.market_data_stale_seconds:
                return (
                    DataQuality.STALE,
                    True,
                    f"Data is {int(age_seconds // 60)} min old during live market session",
                )
            return DataQuality.DELAYED, False, None

        last_td = self.calendar.last_trading_day(now_ist)
        if ts_ist.date() < last_td:
            days_lag = (last_td - ts_ist.date()).days
            if days_lag > 3:
                return (
                    DataQuality.STALE,
                    True,
                    f"Latest candle ({ts_ist.date()}) lags last trading day ({last_td}) by {days_lag} days",
                )
        return DataQuality.HISTORICAL_EOD, False, None

    def fetch_ohlcv(
        self, raw_symbol: str, period: str = "1y", interval: str = "1d"
    ) -> tuple[pd.DataFrame, DataQuality, str | None, str | None]:
        sym, _, _ = normalize_indian_symbol(raw_symbol)
        now_ist = datetime.now(IST)
        try:
            ticker = yf.Ticker(sym)
            df = ticker.history(period=period, interval=interval, auto_adjust=False)
            if df is None or df.empty:
                return pd.DataFrame(), DataQuality.UNAVAILABLE, None, f"No OHLCV data returned for {sym}"
            df = df.dropna(subset=["Close"]).copy()
            if df.empty:
                return pd.DataFrame(), DataQuality.UNAVAILABLE, None, f"All close prices NaN for {sym}"

            if df.index.tzinfo is None:
                df.index = df.index.tz_localize(IST)
            else:
                df.index = df.index.tz_convert(IST)

            last_ts = pd.Timestamp(df.index[-1])
            quality, is_stale, stale_reason = self._assess_staleness(last_ts, now_ist)
            return df, quality, last_ts.to_pydatetime().isoformat(timespec="seconds"), stale_reason
        except Exception as exc:
            logger.warning("Failed fetching OHLCV for %s: %s", sym, exc)
            return pd.DataFrame(), DataQuality.UNAVAILABLE, None, str(exc)

    def fetch_quote(self, raw_symbol: str) -> MarketQuote:
        sym, clean_ticker, exchange = normalize_indian_symbol(raw_symbol)
        now_ist = datetime.now(IST)
        meta = UNIVERSE_BY_SYMBOL.get(sym)
        company_name = meta.company_name if meta else clean_ticker
        sector = meta.sector if meta else "Indian Equities"

        df_daily, quality, ts_iso, stale_reason = self.fetch_ohlcv(sym, period="3mo", interval="1d")
        if df_daily.empty:
            return MarketQuote(
                symbol=sym,
                ticker=clean_ticker,
                exchange=exchange,
                company_name=company_name,
                sector=sector,
                source=self.SOURCE_NAME,
                data_quality=DataQuality.UNAVAILABLE,
                is_stale=True,
                stale_reason=stale_reason or "Market data unavailable",
                data_timestamp_ist=None,
                fetched_at_ist=now_ist.isoformat(timespec="seconds"),
            )

        session = self.calendar.get_session_status(now_ist)
        # During open market, try 15m/5m intraday bar for fresher price timestamp
        intraday_price = None
        intraday_ts_iso = None
        if session.is_market_open:
            try:
                intra = yf.Ticker(sym).history(period="1d", interval="5m")
                if intra is not None and not intra.empty:
                    last_row = intra.dropna(subset=["Close"]).iloc[-1]
                    intraday_price = _safe_float(last_row["Close"])
                    last_idx = pd.Timestamp(intra.dropna(subset=["Close"]).index[-1])
                    quality, is_stale, stale_reason = self._assess_staleness(last_idx, now_ist)
                    intraday_ts_iso = _to_ist_iso(last_idx)
            except Exception:
                pass

        last_row = df_daily.iloc[-1]
        prev_row = df_daily.iloc[-2] if len(df_daily) >= 2 else last_row
        last_price = intraday_price if intraday_price is not None else _safe_float(last_row["Close"])
        prev_close = _safe_float(prev_row["Close"]) if len(df_daily) >= 2 else _safe_float(last_row["Open"])
        change = round(last_price - prev_close, 2) if (last_price is not None and prev_close) else None
        change_pct = round((change / prev_close) * 100, 2) if (change is not None and prev_close) else None

        avg_vol_20 = _safe_int(df_daily["Volume"].tail(20).mean()) if "Volume" in df_daily else None
        high_52w = _safe_float(df_daily["High"].max())
        low_52w = _safe_float(df_daily["Low"].min())

        return MarketQuote(
            symbol=sym,
            ticker=clean_ticker,
            exchange=exchange,
            company_name=company_name,
            sector=sector,
            source=self.SOURCE_NAME,
            data_quality=quality,
            is_stale=(quality in (DataQuality.STALE, DataQuality.UNAVAILABLE)),
            stale_reason=stale_reason,
            data_timestamp_ist=intraday_ts_iso or ts_iso,
            fetched_at_ist=now_ist.isoformat(timespec="seconds"),
            last_price=round(last_price, 2) if last_price is not None else None,
            prev_close=round(prev_close, 2) if prev_close is not None else None,
            change=change,
            change_pct=change_pct,
            open_price=round(_safe_float(last_row["Open"]), 2) if _safe_float(last_row["Open"]) else None,
            day_high=round(_safe_float(last_row["High"]), 2) if _safe_float(last_row["High"]) else None,
            day_low=round(_safe_float(last_row["Low"]), 2) if _safe_float(last_row["Low"]) else None,
            volume=_safe_int(last_row["Volume"]),
            avg_volume_20d=avg_vol_20,
            high_52w=round(high_52w, 2) if high_52w else None,
            low_52w=round(low_52w, 2) if low_52w else None,
        )

    def fetch_fundamentals(self, raw_symbol: str) -> FundamentalSnapshot:
        sym, clean_ticker, _ = normalize_indian_symbol(raw_symbol)
        now_ist = datetime.now(IST).isoformat(timespec="seconds")
        meta = UNIVERSE_BY_SYMBOL.get(sym)
        fallback_name = meta.company_name if meta else clean_ticker

        missing: list[str] = []
        try:
            t = yf.Ticker(sym)
            info = t.info or {}
        except Exception as exc:
            logger.warning("Failed fetching fundamentals for %s: %s", sym, exc)
            return FundamentalSnapshot(
                symbol=sym,
                company_name=fallback_name,
                fetched_at_ist=now_ist,
                missing_fields=["all_fundamentals_unavailable"],
            )

        def pick(key: str, scale: float = 1.0) -> float | None:
            v = _safe_float(info.get(key))
            if v is None:
                missing.append(key)
                return None
            return round(v * scale, 2)

        roe = pick("returnOnEquity", 100.0)
        pe = pick("trailingPE")
        pb = pick("priceToBook")
        eps = pick("trailingEps")
        dte = pick("debtToEquity")
        rev_g = pick("revenueGrowth", 100.0)
        earn_g = pick("earningsGrowth", 100.0)
        margin = pick("profitMargins", 100.0)
        fcf = pick("freeCashflow")
        ocf = pick("operatingCashflow")
        div_y = _safe_float(info.get("dividendYield"))
        # yfinance returns dividendYield either in % (e.g., 3.2) or decimal depending on ticker
        if div_y is not None and div_y < 0.25:
            div_y = round(div_y * 100, 2)
        elif div_y is not None:
            div_y = round(div_y, 2)

        # Approximate ROCE if operatingIncome / (totalAssets - currentLiabilities) or returnOnAssets available
        roce_approx = None
        roa = _safe_float(info.get("returnOnAssets"))
        if roa is not None:
            roce_approx = round(roa * 100.0 * 1.25, 2)  # clearly labelled approx when direct ROCE unavailable

        # Recent corporate actions (dividends)
        recent_divs: list[dict[str, Any]] = []
        try:
            divs = t.dividends
            if divs is not None and not divs.empty:
                for dt_idx, amt in divs.tail(4).items():
                    recent_divs.append({"date": str(pd.Timestamp(dt_idx).date()), "amount_inr": round(float(amt), 2)})
        except Exception:
            pass

        next_earn = None
        try:
            cal = t.calendar
            if isinstance(cal, dict) and cal.get("Earnings Date"):
                ed = cal["Earnings Date"]
                next_earn = str(ed[0]) if isinstance(ed, list) else str(ed)
        except Exception:
            pass

        return FundamentalSnapshot(
            symbol=sym,
            company_name=info.get("longName") or info.get("shortName") or fallback_name,
            sector=info.get("sector") or (meta.sector if meta else None),
            industry=info.get("industry"),
            market_cap_inr=_safe_float(info.get("marketCap")),
            pe_ratio=pe,
            pb_ratio=pb,
            eps_ttm=eps,
            roe_pct=roe,
            roce_approx_pct=roce_approx,
            debt_to_equity=dte,
            revenue_growth_pct=rev_g,
            earnings_growth_pct=earn_g,
            profit_margin_pct=margin,
            free_cash_flow_inr=fcf,
            operating_cash_flow_inr=ocf,
            dividend_yield_pct=div_y,
            next_earnings_date=next_earn,
            recent_dividends=recent_divs,
            fetched_at_ist=now_ist,
            missing_fields=missing,
        )

    def fetch_news(self, raw_symbol: str, limit: int = 8) -> list[NewsItem]:
        sym, _, _ = normalize_indian_symbol(raw_symbol)
        items: list[NewsItem] = []
        try:
            raw_news = yf.Ticker(sym).news or []
            for entry in raw_news[:limit]:
                content = entry.get("content") if isinstance(entry.get("content"), dict) else entry
                title = content.get("title") or entry.get("title") or ""
                if not title:
                    continue
                pub = content.get("provider", {}).get("displayName") if isinstance(content.get("provider"), dict) else entry.get("publisher", "Financial News")
                pub_dt = content.get("pubDate") or entry.get("providerPublishTime")
                if isinstance(pub_dt, (int, float)):
                    pub_iso = datetime.fromtimestamp(pub_dt, tz=IST).isoformat(timespec="seconds")
                else:
                    pub_iso = _to_ist_iso(pub_dt)
                link = ""
                if isinstance(content.get("canonicalUrl"), dict):
                    link = content["canonicalUrl"].get("url", "")
                elif entry.get("link"):
                    link = entry.get("link", "")
                summary = content.get("summary") or content.get("description") or ""
                items.append(
                    NewsItem(
                        title=title,
                        publisher=pub or "Yahoo Finance",
                        published_at_ist=pub_iso,
                        link=link,
                        summary=summary[:400],
                        source="yfinance",
                    )
                )
        except Exception as exc:
            logger.warning("Failed fetching news for %s: %s", sym, exc)
        return items


class AuthorizedIndianDataFeedStatus(BaseModel):
    provider: str
    configured: bool
    mode: str
    notes: str


def get_authorized_feed_statuses() -> list[AuthorizedIndianDataFeedStatus]:
    s = get_settings()
    return [
        AuthorizedIndianDataFeedStatus(
            provider="Zerodha Kite Connect",
            configured=bool(s.zerodha_api_key and s.zerodha_access_token),
            mode="DISABLED_PAPER_MODE" if not s.live_trading_enabled else "READY",
            notes="Requires paid Kite Connect API subscription for live ticks & order execution.",
        ),
        AuthorizedIndianDataFeedStatus(
            provider="Upstox API v2",
            configured=bool(s.upstox_api_key and s.upstox_access_token),
            mode="DISABLED_PAPER_MODE" if not s.live_trading_enabled else "READY",
            notes="Requires Upstox developer app & daily OAuth token.",
        ),
        AuthorizedIndianDataFeedStatus(
            provider="Angel One SmartAPI",
            configured=bool(s.angelone_api_key and s.angelone_client_id),
            mode="DISABLED_PAPER_MODE" if not s.live_trading_enabled else "READY",
            notes="Requires Angel One SmartAPI key, Client ID, PIN & TOTP.",
        ),
        AuthorizedIndianDataFeedStatus(
            provider="Yahoo Finance (yfinance)",
            configured=True,
            mode="ACTIVE_RESEARCH_DELAYED",
            notes="Active supplementary research & historical OHLCV provider (not execution-grade real-time).",
        ),
    ]
