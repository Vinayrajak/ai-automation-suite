"""User-controlled INR portfolio wallet, holdings valuation, and cash accounting."""

from __future__ import annotations

import json
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field

from trading.config import IST
from trading.database import (
    AuditLogRecord,
    HoldingRecord,
    OrderRecord,
    SessionLocal,
    TransactionRecord,
    WalletRecord,
    init_db,
)
from trading.market_data import IndianMarketDataEngine


class HoldingView(BaseModel):
    trade_category: str = "EQUITY_DELIVERY"
    symbol: str
    exchange: str
    company_name: str
    quantity: int
    lot_size: int = 1
    option_type: str | None = None
    strike_price: float | None = None
    expiry_date: str | None = None
    avg_buy_price: float
    current_price: float
    invested_value: float
    current_value: float
    unrealised_pnl: float
    unrealised_pnl_pct: float
    stop_loss: float | None = None
    target_1: float | None = None
    target_2: float | None = None
    thesis: str = ""
    data_quality: str = "HISTORICAL_EOD"
    data_timestamp_ist: str = ""


class PortfolioSummary(BaseModel):
    mode: str
    currency: str = "INR"
    total_capital: float
    available_cash: float
    invested_amount: float
    current_holdings_value: float
    current_portfolio_value: float
    unrealised_pnl: float
    realised_pnl: float
    total_brokerage_and_charges: float
    net_pnl: float
    net_pnl_pct: float
    holdings: list[HoldingView] = Field(default_factory=list)
    updated_at_ist: str


class PortfolioManager:
    """Manages INR wallet capital, holdings, and transaction ledger safely."""

    def __init__(self, market_engine: IndianMarketDataEngine | None = None, mode: str = "paper") -> None:
        init_db()
        self.engine = market_engine or IndianMarketDataEngine()
        self.mode = mode

    def _get_or_create_wallet(self, db) -> WalletRecord:
        w = db.query(WalletRecord).filter(WalletRecord.mode == self.mode).first()
        if not w:
            w = WalletRecord(mode=self.mode, currency="INR", total_capital=1000.0, available_cash=1000.0)
            db.add(w)
            db.commit()
            db.refresh(w)
        return w

    def set_capital(self, new_total_capital: float, reason: str = "User capital adjustment") -> PortfolioSummary:
        """Adjust user-controlled capital (e.g. ₹1,000 -> ₹2,000) without allowing negative cash."""
        if new_total_capital <= 0:
            raise ValueError("Total capital must be positive (INR > 0).")

        with SessionLocal() as db:
            w = self._get_or_create_wallet(db)
            holdings = db.query(HoldingRecord).filter(HoldingRecord.mode == self.mode).all()
            invested = sum(h.quantity * h.avg_buy_price for h in holdings)

            delta = round(new_total_capital - w.total_capital, 2)
            new_cash = round(w.available_cash + delta, 2)
            if new_cash < 0:
                raise ValueError(
                    f"Cannot reduce capital to ₹{new_total_capital:.2f}: ₹{invested:.2f} is currently invested "
                    f"and cash cannot become negative (would be ₹{new_cash:.2f}). Sell holdings first."
                )

            w.total_capital = round(new_total_capital, 2)
            w.available_cash = new_cash
            tx_type = "DEPOSIT" if delta >= 0 else "WITHDRAW"
            db.add(
                TransactionRecord(
                    mode=self.mode,
                    tx_type=tx_type,
                    amount=round(abs(delta), 2),
                    balance_after=new_cash,
                    description=f"{reason} (New capital: ₹{new_total_capital:.2f})",
                )
            )
            db.add(
                AuditLogRecord(
                    actor="USER",
                    action="UPDATE_CAPITAL",
                    target=self.mode,
                    status="OK",
                    details_json=json.dumps({"delta_inr": delta, "new_total_capital": new_total_capital}),
                )
            )
            db.commit()

        return self.get_summary()

    def get_summary(self, fetch_live_prices: bool = True) -> PortfolioSummary:
        with SessionLocal() as db:
            w = self._get_or_create_wallet(db)
            holdings_db = db.query(HoldingRecord).filter(HoldingRecord.mode == self.mode).all()

            views: list[HoldingView] = []
            invested_total = 0.0
            current_holdings_val = 0.0

            for h in holdings_db:
                inv_val = round(h.quantity * h.avg_buy_price, 2)
                invested_total += inv_val
                cur_price = h.avg_buy_price
                qual = "HISTORICAL_EOD"
                ts = ""
                if fetch_live_prices:
                    q = self.engine.get_quote(h.symbol)
                    if q.last_price is not None:
                        cur_price = q.last_price
                    qual = q.data_quality.value
                    ts = q.data_timestamp_ist or q.fetched_at_ist
                cur_val = round(h.quantity * cur_price, 2)
                current_holdings_val += cur_val
                unr = round(cur_val - inv_val, 2)
                unr_pct = round((unr / inv_val) * 100.0, 2) if inv_val > 0 else 0.0
                views.append(
                    HoldingView(
                        trade_category=getattr(h, "trade_category", "EQUITY_DELIVERY") or "EQUITY_DELIVERY",
                        symbol=h.symbol,
                        exchange=h.exchange,
                        company_name=h.company_name,
                        quantity=h.quantity,
                        lot_size=getattr(h, "lot_size", 1) or 1,
                        option_type=getattr(h, "option_type", None),
                        strike_price=getattr(h, "strike_price", None),
                        expiry_date=getattr(h, "expiry_date", None),
                        avg_buy_price=round(h.avg_buy_price, 2),
                        current_price=round(cur_price, 2),
                        invested_value=inv_val,
                        current_value=cur_val,
                        unrealised_pnl=unr,
                        unrealised_pnl_pct=unr_pct,
                        stop_loss=h.stop_loss,
                        target_1=h.target_1,
                        target_2=h.target_2,
                        thesis=h.thesis,
                        data_quality=qual,
                        data_timestamp_ist=ts,
                    )
                )

            unrealised_total = round(current_holdings_val - invested_total, 2)
            total_port_val = round(w.available_cash + current_holdings_val, 2)
            net_pnl = round(total_port_val - w.total_capital, 2)
            net_pnl_pct = round((net_pnl / w.total_capital) * 100.0, 2) if w.total_capital > 0 else 0.0

            return PortfolioSummary(
                mode=self.mode,
                currency=w.currency,
                total_capital=round(w.total_capital, 2),
                available_cash=round(w.available_cash, 2),
                invested_amount=round(invested_total, 2),
                current_holdings_value=round(current_holdings_val, 2),
                current_portfolio_value=total_port_val,
                unrealised_pnl=unrealised_total,
                realised_pnl=round(w.realised_pnl, 2),
                total_brokerage_and_charges=round(w.total_charges, 2),
                net_pnl=net_pnl,
                net_pnl_pct=net_pnl_pct,
                holdings=views,
                updated_at_ist=datetime.now(IST).isoformat(timespec="seconds"),
            )

    def get_transactions(self, limit: int = 50) -> list[dict[str, Any]]:
        with SessionLocal() as db:
            rows = (
                db.query(TransactionRecord)
                .filter(TransactionRecord.mode == self.mode)
                .order_by(TransactionRecord.id.desc())
                .limit(limit)
                .all()
            )
            return [
                {
                    "id": r.id,
                    "tx_type": r.tx_type,
                    "amount": r.amount,
                    "balance_after": r.balance_after,
                    "symbol": r.symbol,
                    "description": r.description,
                    "created_at": r.created_at.isoformat() if r.created_at else "",
                }
                for r in rows
            ]

    def get_orders(self, limit: int = 50) -> list[dict[str, Any]]:
        with SessionLocal() as db:
            rows = (
                db.query(OrderRecord)
                .filter(OrderRecord.mode == self.mode)
                .order_by(OrderRecord.id.desc())
                .limit(limit)
                .all()
            )
            return [
                {
                    "id": r.id,
                    "trade_category": getattr(r, "trade_category", "EQUITY_DELIVERY") or "EQUITY_DELIVERY",
                    "symbol": r.symbol,
                    "exchange": r.exchange,
                    "side": r.side,
                    "order_type": r.order_type,
                    "quantity": r.quantity,
                    "lot_size": getattr(r, "lot_size", 1) or 1,
                    "option_type": getattr(r, "option_type", None),
                    "strike_price": getattr(r, "strike_price", None),
                    "expiry_date": getattr(r, "expiry_date", None),
                    "executed_price": r.executed_price,
                    "gross_value": r.gross_value,
                    "charges_total": r.charges_total,
                    "slippage_cost": r.slippage_cost,
                    "realised_pnl": r.realised_pnl,
                    "status": r.status,
                    "reason": r.reason,
                    "market_data_timestamp": r.market_data_timestamp,
                    "created_at": r.created_at.isoformat() if r.created_at else "",
                }
                for r in rows
            ]
