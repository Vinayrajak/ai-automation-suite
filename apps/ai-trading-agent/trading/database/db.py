"""Database engine, session factory, and initialization helpers."""

from __future__ import annotations

from collections.abc import Generator
from pathlib import Path

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import Session, sessionmaker

from trading.config import get_settings
from trading.database.models import Base, SettingRecord, WalletRecord


def _ensure_sqlite_dir(db_url: str) -> None:
    if db_url.startswith("sqlite:///"):
        raw_path = db_url.replace("sqlite:///", "", 1)
        if raw_path and raw_path != ":memory:":
            Path(raw_path).parent.mkdir(parents=True, exist_ok=True)


_settings = get_settings()
_ensure_sqlite_dir(_settings.database_url)

engine = create_engine(
    _settings.database_url,
    connect_args={"check_same_thread": False} if _settings.database_url.startswith("sqlite") else {},
    future=True,
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def _migrate_sqlite_columns(target_engine) -> None:
    """Safely add new columns to existing SQLite tables if upgrading in-place."""
    insp = inspect(target_engine)
    additions = {
        "holdings": [
            ("trade_category", "VARCHAR(32) NOT NULL DEFAULT 'EQUITY_DELIVERY'"),
            ("lot_size", "INTEGER NOT NULL DEFAULT 1"),
            ("option_type", "VARCHAR(8)"),
            ("strike_price", "FLOAT"),
            ("expiry_date", "VARCHAR(32)"),
        ],
        "orders": [
            ("trade_category", "VARCHAR(32) NOT NULL DEFAULT 'EQUITY_DELIVERY'"),
            ("lot_size", "INTEGER NOT NULL DEFAULT 1"),
            ("option_type", "VARCHAR(8)"),
            ("strike_price", "FLOAT"),
            ("expiry_date", "VARCHAR(32)"),
        ],
    }
    with target_engine.begin() as conn:
        for table, cols in additions.items():
            if not insp.has_table(table):
                continue
            existing = {c["name"] for c in insp.get_columns(table)}
            for col_name, col_def in cols:
                if col_name not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_def}"))


def init_db(custom_engine=None) -> None:
    """Create all tables, apply safe column upgrades, and seed default paper wallet if missing."""
    target_engine = custom_engine or engine
    Base.metadata.create_all(bind=target_engine)
    _migrate_sqlite_columns(target_engine)
    local_session = sessionmaker(bind=target_engine, autoflush=False, autocommit=False, expire_on_commit=False)
    with local_session() as db:
        paper_wallet = db.query(WalletRecord).filter(WalletRecord.mode == "paper").first()
        if not paper_wallet:
            cap = _settings.initial_capital_inr
            db.add(
                WalletRecord(
                    mode="paper",
                    currency="INR",
                    total_capital=cap,
                    available_cash=cap,
                    realised_pnl=0.0,
                    total_charges=0.0,
                )
            )
        kill_setting = db.query(SettingRecord).filter(SettingRecord.key == "global_kill_switch").first()
        if not kill_setting:
            db.add(SettingRecord(key="global_kill_switch", value_json="false"))
        db.commit()


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
