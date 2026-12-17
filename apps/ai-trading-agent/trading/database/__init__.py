"""SQLite persistence layer for the Indian Market AI Trading Agent."""

from trading.database.db import SessionLocal, engine, get_db, init_db
from trading.database.models import (
    AgentReportRecord,
    AuditLogRecord,
    BacktestRunRecord,
    Base,
    HoldingRecord,
    MarketSnapshotRecord,
    NotificationRecord,
    OrderRecord,
    RecommendationRecord,
    SettingRecord,
    TransactionRecord,
    WalletRecord,
    WatchlistRecord,
)

__all__ = [
    "AgentReportRecord",
    "AuditLogRecord",
    "BacktestRunRecord",
    "Base",
    "HoldingRecord",
    "MarketSnapshotRecord",
    "NotificationRecord",
    "OrderRecord",
    "RecommendationRecord",
    "SessionLocal",
    "SettingRecord",
    "TransactionRecord",
    "WalletRecord",
    "WatchlistRecord",
    "engine",
    "get_db",
    "init_db",
]
