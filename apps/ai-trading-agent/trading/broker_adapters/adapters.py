"""Modular Indian Broker Adapter layer (Zerodha Kite, Upstox, Angel One) — LIVE execution disabled."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from trading.config import IST, get_settings
from trading.market_data import normalize_indian_symbol
from trading.risk_management import calculate_delivery_charges


class BrokerStatus(BaseModel):
    broker: str
    supported_exchanges: list[str]
    configured: bool
    live_execution_enabled: bool
    status_message: str


class BrokerOrderPreview(BaseModel):
    preview_id: str
    broker: str
    symbol: str
    exchange: str
    product: str = "CNC"  # Cash and Carry (Delivery only — NO MIS/F&O)
    side: Literal["BUY", "SELL"]
    quantity: int
    estimated_price: float
    estimated_gross_inr: float
    estimated_charges_inr: float
    requires_human_approval: bool = True
    live_execution_blocked: bool = True
    block_reason: str
    created_at_ist: str


class IndianBrokerRouter:
    """Future live-broker adapter with strict human-in-the-loop order previews & hard safety lock."""

    SUPPORTED_BROKERS = {
        "zerodha": "Zerodha Kite Connect",
        "upstox": "Upstox API v2",
        "angelone": "Angel One SmartAPI",
    }

    def __init__(self) -> None:
        self.settings = get_settings()

    def get_broker_statuses(self) -> list[BrokerStatus]:
        s = self.settings
        return [
            BrokerStatus(
                broker="Zerodha Kite Connect",
                supported_exchanges=["NSE", "BSE"],
                configured=bool(s.zerodha_api_key and s.zerodha_access_token),
                live_execution_enabled=False,
                status_message=(
                    "Credentials configured (live execution locked in Paper Mode)"
                    if (s.zerodha_api_key and s.zerodha_access_token)
                    else "Not configured — add ZERODHA_API_KEY & ZERODHA_ACCESS_TOKEN in .env when ready for live."
                ),
            ),
            BrokerStatus(
                broker="Upstox API v2",
                supported_exchanges=["NSE", "BSE"],
                configured=bool(s.upstox_api_key and s.upstox_access_token),
                live_execution_enabled=False,
                status_message=(
                    "Credentials configured (live execution locked in Paper Mode)"
                    if (s.upstox_api_key and s.upstox_access_token)
                    else "Not configured — add UPSTOX_API_KEY & UPSTOX_ACCESS_TOKEN in .env when ready."
                ),
            ),
            BrokerStatus(
                broker="Angel One SmartAPI",
                supported_exchanges=["NSE", "BSE"],
                configured=bool(s.angelone_api_key and s.angelone_client_id),
                live_execution_enabled=False,
                status_message=(
                    "Credentials configured (live execution locked in Paper Mode)"
                    if (s.angelone_api_key and s.angelone_client_id)
                    else "Not configured — add ANGELONE_API_KEY & ANGELONE_CLIENT_ID in .env when ready."
                ),
            ),
            BrokerStatus(
                broker="Alpaca (Excluded)",
                supported_exchanges=["US_EQUITIES_ONLY"],
                configured=False,
                live_execution_enabled=False,
                status_message="Alpaca does NOT support NSE/BSE Indian equity execution.",
            ),
        ]

    def preview_live_order(
        self, broker_key: str, symbol: str, side: Literal["BUY", "SELL"], quantity: int, estimated_price: float
    ) -> BrokerOrderPreview:
        sym, _, exchange = normalize_indian_symbol(symbol)
        broker_name = self.SUPPORTED_BROKERS.get(broker_key.lower(), broker_key)
        gross = round(quantity * estimated_price, 2)
        charges = calculate_delivery_charges(side, gross, exchange).total_charges
        return BrokerOrderPreview(
            preview_id=str(uuid.uuid4())[:12],
            broker=broker_name,
            symbol=sym,
            exchange=exchange,
            product="CNC",
            side=side,
            quantity=quantity,
            estimated_price=estimated_price,
            estimated_gross_inr=gross,
            estimated_charges_inr=charges,
            requires_human_approval=True,
            live_execution_blocked=True,
            block_reason=(
                "Live broker order placement is intentionally disabled in the initial version. "
                "Every future real-money order requires explicit human confirmation and LIVE_TRADING_ENABLED=true."
            ),
            created_at_ist=datetime.now(IST).isoformat(timespec="seconds"),
        )
