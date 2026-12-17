"""Simulated INR Cash Delivery Paper Trading Engine with Indian statutory charges & market-hours guard."""

from __future__ import annotations

import json
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from trading.config import IST
from trading.database import (
    AuditLogRecord,
    HoldingRecord,
    NotificationRecord,
    OrderRecord,
    SessionLocal,
    SettingRecord,
    TransactionRecord,
    WalletRecord,
    init_db,
)
from trading.market_data import DataQuality, IndianMarketDataEngine, normalize_indian_symbol
from trading.risk_management import (
    calculate_delivery_charges,
    calculate_intraday_charges,
    calculate_options_buy_charges,
)


class PaperOrderRequest(BaseModel):
    symbol: str
    trade_category: Literal["EQUITY_DELIVERY", "EQUITY_INTRADAY", "OPTION_CALL_BUY", "OPTION_PUT_BUY"] = "EQUITY_DELIVERY"
    side: Literal["BUY", "SELL"]
    quantity: int = Field(gt=0)  # Shares for equity, or total units (lots * lot_size) / lots when lot_size > 1
    lot_size: int = Field(default=1, ge=1)
    option_type: Literal["CE", "PE"] | None = None
    strike_price: float | None = None
    expiry_date: str | None = None
    verified_option_premium: float | None = None
    order_type: Literal["MARKET", "LIMIT"] = "MARKET"
    limit_price: float | None = None
    stop_loss: float | None = None
    target_1: float | None = None
    target_2: float | None = None
    thesis: str = ""
    idempotency_key: str | None = None
    allow_eod_practice_fill: bool = False  # If market closed, must explicitly opt into clearly labelled EOD practice fill


class PaperOrderResult(BaseModel):
    accepted: bool
    status: str  # FILLED | SIMULATED_EOD_PRACTICE | REJECTED | DUPLICATE
    message: str
    order_id: int | None = None
    trade_category: str = "EQUITY_DELIVERY"
    symbol: str
    side: str
    quantity: int
    executed_price: float | None = None
    gross_value: float = 0.0
    charges_total: float = 0.0
    slippage_cost: float = 0.0
    realised_pnl: float = 0.0
    available_cash_after: float | None = None
    data_timestamp_ist: str = ""


class PaperTradingEngine:
    """Executes virtual NSE/BSE cash-delivery orders on a separate ₹1,000 paper portfolio."""

    SLIPPAGE_BPS = 5.0  # 0.05% realistic liquidity slippage

    def __init__(self, market_engine: IndianMarketDataEngine | None = None) -> None:
        init_db()
        self.engine = market_engine or IndianMarketDataEngine()

    def _is_kill_switch_active(self, db) -> bool:
        rec = db.query(SettingRecord).filter(SettingRecord.key == "global_kill_switch").first()
        return bool(rec and rec.value_json.strip().lower() == "true")

    def place_order(self, req: PaperOrderRequest) -> PaperOrderResult:
        sym, clean_ticker, exchange = normalize_indian_symbol(req.symbol)
        now_ist = datetime.now(IST).isoformat(timespec="seconds")

        with SessionLocal() as db:
            # 1. Duplicate order guard
            if req.idempotency_key:
                existing = db.query(OrderRecord).filter(OrderRecord.idempotency_key == req.idempotency_key).first()
                if existing:
                    return PaperOrderResult(
                        accepted=False,
                        status="DUPLICATE",
                        message=f"Duplicate order blocked (idempotency key '{req.idempotency_key}' already processed).",
                        order_id=existing.id,
                        symbol=sym,
                        side=req.side,
                        quantity=req.quantity,
                    )

            # 2. Kill switch guard (allows SELL exits for capital protection, blocks BUY)
            if req.side == "BUY" and self._is_kill_switch_active(db):
                return PaperOrderResult(
                    accepted=False,
                    status="REJECTED",
                    message="Global trading kill switch is ACTIVE. New BUY orders are blocked.",
                    symbol=sym,
                    side=req.side,
                    quantity=req.quantity,
                )

            # 3. Verified market price & market-hours guard
            is_option = req.trade_category in ("OPTION_CALL_BUY", "OPTION_PUT_BUY")
            session = self.engine.get_session_status()
            if not session.is_market_open and not req.allow_eod_practice_fill:
                return PaperOrderResult(
                    accepted=False,
                    status="REJECTED",
                    message=(
                        f"Indian market is currently closed ({session.session_label}). "
                        "Per safety rules, paper orders do not pretend a live fill occurred while closed. "
                        f"Next open: {session.next_open_ist} (or enable explicit EOD practice simulation)."
                    ),
                    trade_category=req.trade_category,
                    symbol=sym,
                    side=req.side,
                    quantity=req.quantity,
                    data_timestamp_ist=now_ist,
                )

            if is_option:
                if req.verified_option_premium is None or req.verified_option_premium <= 0:
                    return PaperOrderResult(
                        accepted=False,
                        status="REJECTED",
                        message=(
                            "Verified option-chain premium is UNAVAILABLE. "
                            "Cannot simulate an option order without verified option-chain pricing."
                        ),
                        trade_category=req.trade_category,
                        symbol=sym,
                        side=req.side,
                        quantity=req.quantity,
                    )
                ref_price = float(req.verified_option_premium)
                data_source_name = "Verified Option Chain"
                data_ts = now_ist
                company_name = f"{clean_ticker} {int(req.strike_price) if req.strike_price else ''} {req.option_type or ''}".strip()
            else:
                quote = self.engine.get_quote(sym)
                if quote.data_quality == DataQuality.UNAVAILABLE or quote.last_price is None or quote.last_price <= 0:
                    return PaperOrderResult(
                        accepted=False,
                        status="REJECTED",
                        message=f"Verified price unavailable for {sym}. Cannot simulate fill without real price data.",
                        trade_category=req.trade_category,
                        symbol=sym,
                        side=req.side,
                        quantity=req.quantity,
                    )
                ref_price = float(quote.last_price)
                data_source_name = quote.source
                data_ts = quote.data_timestamp_ist or now_ist
                company_name = quote.company_name

            # Intraday cutoff guard during live market hours
            if req.trade_category == "EQUITY_INTRADAY" and req.side == "BUY" and session.is_market_open:
                if datetime.now(IST).hour > 14 or (datetime.now(IST).hour == 14 and datetime.now(IST).minute >= 45):
                    return PaperOrderResult(
                        accepted=False,
                        status="REJECTED",
                        message="Equity Intraday new BUY cutoff (14:45 IST) passed — too close to 15:15 IST same-day square-off.",
                        trade_category=req.trade_category,
                        symbol=sym,
                        side=req.side,
                        quantity=req.quantity,
                    )

            # Limit price validation
            if req.order_type == "LIMIT":
                if req.limit_price is None or req.limit_price <= 0:
                    return PaperOrderResult(
                        accepted=False,
                        status="REJECTED",
                        message="Limit price must be > 0 for LIMIT orders.",
                        symbol=sym,
                        side=req.side,
                        quantity=req.quantity,
                    )
                if req.side == "BUY" and req.limit_price < ref_price:
                    return PaperOrderResult(
                        accepted=False,
                        status="REJECTED",
                        message=f"BUY Limit ₹{req.limit_price:.2f} is below current market price ₹{ref_price:.2f} (not filled immediately).",
                        symbol=sym,
                        side=req.side,
                        quantity=req.quantity,
                    )
                if req.side == "SELL" and req.limit_price > ref_price:
                    return PaperOrderResult(
                        accepted=False,
                        status="REJECTED",
                        message=f"SELL Limit ₹{req.limit_price:.2f} is above current market price ₹{ref_price:.2f} (not filled immediately).",
                        symbol=sym,
                        side=req.side,
                        quantity=req.quantity,
                    )

            slip_rate = self.SLIPPAGE_BPS / 10_000.0
            exec_price = round(ref_price * (1 + slip_rate) if req.side == "BUY" else ref_price * (1 - slip_rate), 2)
            effective_units = req.quantity * (req.lot_size if is_option else 1)
            slippage_cost = round(abs(exec_price - ref_price) * effective_units, 2)
            gross_val = round(exec_price * effective_units, 2)

            if req.trade_category == "EQUITY_INTRADAY":
                charges = calculate_intraday_charges(req.side, gross_val, exchange)
            elif is_option:
                charges = calculate_options_buy_charges(req.side, gross_val, exchange)
            else:
                charges = calculate_delivery_charges(req.side, gross_val, exchange)

            wallet = db.query(WalletRecord).filter(WalletRecord.mode == "paper").first()
            if not wallet:
                wallet = WalletRecord(mode="paper", currency="INR", total_capital=1000.0, available_cash=1000.0)
                db.add(wallet)
                db.flush()

            fill_status = "FILLED" if session.is_market_open else "SIMULATED_EOD_PRACTICE"
            realised_pnl = 0.0

            if req.side == "BUY":
                total_debit = round(gross_val + charges.total_charges, 2)
                if total_debit > wallet.available_cash:
                    return PaperOrderResult(
                        accepted=False,
                        status="REJECTED",
                        message=(
                            f"Insufficient paper cash: order requires ₹{total_debit:.2f} "
                            f"(₹{gross_val:.2f} + ₹{charges.total_charges:.2f} charges), "
                            f"but available cash is ₹{wallet.available_cash:.2f}."
                        ),
                        symbol=sym,
                        side=req.side,
                        quantity=req.quantity,
                    )

                wallet.available_cash = round(wallet.available_cash - total_debit, 2)
                wallet.total_charges = round(wallet.total_charges + charges.total_charges, 2)

                holding = (
                    db.query(HoldingRecord)
                    .filter(
                        HoldingRecord.mode == "paper",
                        HoldingRecord.symbol == sym,
                        HoldingRecord.trade_category == req.trade_category,
                    )
                    .first()
                )
                if holding:
                    new_qty = holding.quantity + effective_units
                    new_avg = ((holding.quantity * holding.avg_buy_price) + gross_val) / new_qty
                    holding.quantity = new_qty
                    holding.avg_buy_price = round(new_avg, 2)
                    if req.stop_loss is not None:
                        holding.stop_loss = req.stop_loss
                    if req.target_1 is not None:
                        holding.target_1 = req.target_1
                    if req.target_2 is not None:
                        holding.target_2 = req.target_2
                else:
                    db.add(
                        HoldingRecord(
                            mode="paper",
                            trade_category=req.trade_category,
                            symbol=sym,
                            exchange=exchange,
                            company_name=company_name,
                            quantity=effective_units,
                            lot_size=req.lot_size if is_option else 1,
                            option_type=req.option_type,
                            strike_price=req.strike_price,
                            expiry_date=req.expiry_date,
                            avg_buy_price=exec_price,
                            stop_loss=req.stop_loss,
                            target_1=req.target_1,
                            target_2=req.target_2,
                            thesis=req.thesis or f"Paper {req.trade_category} buy of {clean_ticker}",
                        )
                    )

                db.add(
                    TransactionRecord(
                        mode="paper",
                        tx_type="BUY",
                        amount=total_debit,
                        balance_after=wallet.available_cash,
                        symbol=sym,
                        description=f"Paper {req.trade_category} BUY {effective_units} {sym} @ ₹{exec_price:.2f} + charges ₹{charges.total_charges:.2f}",
                    )
                )

            else:  # SELL (Exit existing holding only — NO naked options selling or short selling)
                holding = (
                    db.query(HoldingRecord)
                    .filter(
                        HoldingRecord.mode == "paper",
                        HoldingRecord.symbol == sym,
                        HoldingRecord.trade_category == req.trade_category,
                    )
                    .first()
                )
                if not holding or holding.quantity < effective_units:
                    held_qty = holding.quantity if holding else 0
                    return PaperOrderResult(
                        accepted=False,
                        status="REJECTED",
                        message=(
                            f"Short selling / naked option selling is disabled: tried to SELL {effective_units} units of "
                            f"{sym} ({req.trade_category}), but only {held_qty} held."
                        ),
                        trade_category=req.trade_category,
                        symbol=sym,
                        side=req.side,
                        quantity=req.quantity,
                    )

                net_credit = round(gross_val - charges.total_charges, 2)
                cost_basis = round(holding.avg_buy_price * effective_units, 2)
                realised_pnl = round(net_credit - cost_basis, 2)

                wallet.available_cash = round(wallet.available_cash + net_credit, 2)
                wallet.realised_pnl = round(wallet.realised_pnl + realised_pnl, 2)
                wallet.total_charges = round(wallet.total_charges + charges.total_charges, 2)

                if holding.quantity == effective_units:
                    db.delete(holding)
                else:
                    holding.quantity -= effective_units

                db.add(
                    TransactionRecord(
                        mode="paper",
                        tx_type="SELL",
                        amount=net_credit,
                        balance_after=wallet.available_cash,
                        symbol=sym,
                        description=(
                            f"Paper {req.trade_category} SELL {effective_units} {sym} @ ₹{exec_price:.2f} - charges ₹{charges.total_charges:.2f} "
                            f"(Realised P&L: ₹{realised_pnl:+.2f})"
                        ),
                    )
                )

            order = OrderRecord(
                mode="paper",
                trade_category=req.trade_category,
                idempotency_key=req.idempotency_key,
                symbol=sym,
                exchange=exchange,
                side=req.side,
                order_type=req.order_type,
                quantity=effective_units,
                lot_size=req.lot_size if is_option else 1,
                option_type=req.option_type,
                strike_price=req.strike_price,
                expiry_date=req.expiry_date,
                requested_price=req.limit_price or ref_price,
                executed_price=exec_price,
                gross_value=gross_val,
                charges_total=charges.total_charges,
                charges_breakdown_json=charges.model_dump_json(),
                slippage_cost=slippage_cost,
                realised_pnl=realised_pnl,
                status=fill_status,
                reason=req.thesis or f"Paper {req.trade_category} {req.side} order",
                market_data_timestamp=data_ts,
                data_source=data_source_name,
            )
            db.add(order)
            db.flush()

            db.add(
                AuditLogRecord(
                    actor="PAPER_ENGINE",
                    action=f"PAPER_{req.side}",
                    target=sym,
                    status=fill_status,
                    details_json=json.dumps(
                        {
                            "order_id": order.id,
                            "qty": req.quantity,
                            "exec_price": exec_price,
                            "charges": charges.total_charges,
                            "realised_pnl": realised_pnl,
                        }
                    ),
                )
            )
            db.add(
                NotificationRecord(
                    category=req.side,
                    severity="INFO",
                    symbol=sym,
                    title=f"Paper {req.side} {fill_status}: {req.quantity} {clean_ticker}",
                    message=(
                        f"Executed {req.side} {req.quantity} shares of {sym} @ ₹{exec_price:.2f} "
                        f"(Charges: ₹{charges.total_charges:.2f}). Cash left: ₹{wallet.available_cash:.2f}."
                    ),
                )
            )
            db.commit()

            return PaperOrderResult(
                accepted=True,
                status=fill_status,
                message=f"Paper {req.trade_category} {req.side} {fill_status}: {effective_units} {sym} @ ₹{exec_price:.2f}",
                order_id=order.id,
                trade_category=req.trade_category,
                symbol=sym,
                side=req.side,
                quantity=effective_units,
                executed_price=exec_price,
                gross_value=gross_val,
                charges_total=charges.total_charges,
                slippage_cost=slippage_cost,
                realised_pnl=realised_pnl,
                available_cash_after=wallet.available_cash,
                data_timestamp_ist=data_ts,
            )
