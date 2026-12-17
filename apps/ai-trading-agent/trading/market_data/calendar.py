"""Indian market trading hours, session state, and holiday calendar in IST (Asia/Kolkata)."""

from __future__ import annotations

from datetime import date, datetime, time, timedelta
from enum import Enum

import exchange_calendars as xcals
import pandas as pd
from pydantic import BaseModel

from trading.config import IST


class MarketSessionState(str, Enum):
    PRE_OPEN = "PRE_OPEN"
    OPEN = "OPEN"
    POST_CLOSE = "POST_CLOSE"
    CLOSED_WEEKEND = "CLOSED_WEEKEND"
    CLOSED_HOLIDAY = "CLOSED_HOLIDAY"
    CLOSED_AFTER_HOURS = "CLOSED_AFTER_HOURS"


class MarketSessionStatus(BaseModel):
    exchange: str = "NSE/BSE"
    timezone: str = "Asia/Kolkata"
    current_time_ist: str
    state: MarketSessionState
    is_trading_day: bool
    is_market_open: bool
    session_label: str
    next_open_ist: str
    last_trading_day: str


# Supplemental NSE/BSE holidays (kept updated for known national holidays when calendar lags)
KNOWN_INDIA_HOLIDAYS: set[date] = {
    date(2026, 1, 26),   # Republic Day
    date(2026, 3, 3),    # Holi
    date(2026, 3, 26),   # Shri Ram Navami
    date(2026, 3, 31),   # Shri Mahavir Jayanti
    date(2026, 4, 3),    # Good Friday
    date(2026, 4, 14),   # Dr. Baba Saheb Ambedkar Jayanti
    date(2026, 5, 1),    # Maharashtra Day
    date(2026, 5, 28),   # Bakri Id
    date(2026, 6, 26),   # Muharram
    date(2026, 9, 14),   # Ganesh Chaturthi
    date(2026, 10, 2),   # Mahatma Gandhi Jayanti
    date(2026, 10, 20),  # Dussehra
    date(2026, 11, 10),  # Diwali Balipratipada
    date(2026, 11, 24),  # Guru Nanak Jayanti
    date(2026, 12, 25),  # Christmas
}


class IndianMarketCalendar:
    """NSE/BSE session & holiday calendar using exchange_calendars (XBOM) + IST hours."""

    PRE_OPEN_START = time(9, 0)
    MARKET_OPEN = time(9, 15)
    MARKET_CLOSE = time(15, 30)
    POST_CLOSE_END = time(16, 0)

    def __init__(self) -> None:
        self._cal = xcals.get_calendar("XBOM")

    def is_trading_day(self, d: date) -> bool:
        if d.weekday() >= 5 or d in KNOWN_INDIA_HOLIDAYS:
            return False
        ts = pd.Timestamp(d)
        try:
            return bool(self._cal.is_session(ts))
        except Exception:
            return d.weekday() < 5

    def last_trading_day(self, ref_dt: datetime | None = None) -> date:
        dt = (ref_dt or datetime.now(IST)).astimezone(IST)
        d = dt.date()
        if self.is_trading_day(d) and dt.time() >= self.MARKET_OPEN:
            return d
        d -= timedelta(days=1)
        for _ in range(15):
            if self.is_trading_day(d):
                return d
            d -= timedelta(days=1)
        return d

    def next_trading_day(self, ref_dt: datetime | None = None) -> date:
        dt = (ref_dt or datetime.now(IST)).astimezone(IST)
        d = dt.date()
        if self.is_trading_day(d) and dt.time() < self.MARKET_OPEN:
            return d
        d += timedelta(days=1)
        for _ in range(15):
            if self.is_trading_day(d):
                return d
            d += timedelta(days=1)
        return d

    def get_session_status(self, now: datetime | None = None) -> MarketSessionStatus:
        dt = (now or datetime.now(IST)).astimezone(IST)
        d = dt.date()
        t = dt.time()

        trading_day = self.is_trading_day(d)
        is_open = False

        if d.weekday() >= 5:
            state = MarketSessionState.CLOSED_WEEKEND
            label = "Market Closed (Weekend)"
        elif not trading_day:
            state = MarketSessionState.CLOSED_HOLIDAY
            label = "Market Closed (Exchange Holiday)"
        elif self.PRE_OPEN_START <= t < self.MARKET_OPEN:
            state = MarketSessionState.PRE_OPEN
            label = "Pre-Open Order Collection (09:00–09:15 IST)"
        elif self.MARKET_OPEN <= t < self.MARKET_CLOSE:
            state = MarketSessionState.OPEN
            label = "Live Continuous Market Session (09:15–15:30 IST)"
            is_open = True
        elif self.MARKET_CLOSE <= t < self.POST_CLOSE_END:
            state = MarketSessionState.POST_CLOSE
            label = "Closing / Post-Close Session (15:30–16:00 IST)"
        else:
            state = MarketSessionState.CLOSED_AFTER_HOURS
            label = "Market Closed (After Hours)"

        next_d = self.next_trading_day(dt)
        next_open = datetime.combine(next_d, self.MARKET_OPEN, tzinfo=IST)

        return MarketSessionStatus(
            current_time_ist=dt.isoformat(timespec="seconds"),
            state=state,
            is_trading_day=trading_day,
            is_market_open=is_open,
            session_label=label,
            next_open_ist=next_open.isoformat(timespec="seconds"),
            last_trading_day=self.last_trading_day(dt).isoformat(),
        )
