"""Central configuration and Indian market constants (IST, equity delivery charges)."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from zoneinfo import ZoneInfo

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

IST = ZoneInfo("Asia/Kolkata")
PROJECT_ROOT = Path(__file__).resolve().parent.parent


class IndianDeliveryCharges:
    """Statutory taxes and delivery fees for Indian Cash Equity Delivery (NSE/BSE).

    Values follow current Indian equity delivery norms:
    - Brokerage: ₹0 for zero-brokerage delivery (e.g. Zerodha/Upstox delivery) or configurable %
    - STT (Securities Transaction Tax): 0.10% on BOTH buy and sell delivery value
    - Exchange Transaction Charge: NSE 0.00297% (or BSE 0.00375%) on turnover
    - SEBI Turnover Fee: ₹10 per crore (0.0001%) on turnover
    - IPFT (Investor Protection Fund Trust, NSE): ₹10 per crore (0.0001%) on turnover
    - Stamp Duty: 0.015% on BUY value only (Indian Stamp Act)
    - GST: 18% on (Brokerage + Exchange Txn Charge + SEBI Fee + IPFT)
    - DP (Depository Participant) Charge: ~₹15.93 (₹13.50 + 18% GST) per ISIN debit on SELL only
      (configurable; defaults to 0 or 15.93 depending on simulation profile)
    """

    STT_RATE_DELIVERY: float = 0.001  # 0.1% on buy & sell
    NSE_EXCHANGE_TXN_RATE: float = 0.0000297  # 0.00297%
    BSE_EXCHANGE_TXN_RATE: float = 0.0000375  # 0.00375%
    SEBI_FEE_RATE: float = 0.000001  # ₹10 / crore
    IPFT_NSE_RATE: float = 0.000001  # ₹10 / crore
    STAMP_DUTY_BUY_RATE: float = 0.00015  # 0.015% on buy only
    GST_RATE: float = 0.18  # 18% on brokerage + exchange + sebi + ipft
    DEFAULT_DP_SELL_CHARGE: float = 15.93  # CDSL/NSDL debit charge on delivery sell


class IndianIntradayCharges:
    """Statutory taxes and brokerage for Cash Equity Intraday (same-day square-off, no DP fee)."""

    BROKERAGE_PCT: float = 0.0003  # 0.03% capped at ₹20 per order (standard discount broker)
    BROKERAGE_CAP_INR: float = 20.0
    STT_RATE_SELL: float = 0.00025  # 0.025% on SELL leg only
    NSE_EXCHANGE_TXN_RATE: float = 0.0000297
    BSE_EXCHANGE_TXN_RATE: float = 0.0000375
    SEBI_FEE_RATE: float = 0.000001
    IPFT_NSE_RATE: float = 0.000001
    STAMP_DUTY_BUY_RATE: float = 0.00003  # 0.003% on BUY leg only
    GST_RATE: float = 0.18


class IndianOptionsCharges:
    """Statutory taxes and brokerage for NSE Index/Equity Options BUY (Long Call / Long Put)."""

    BROKERAGE_FLAT_INR: float = 20.0  # Flat ₹20 per executed F&O order
    STT_RATE_SELL: float = 0.001  # 0.1% on SELL premium value only (0 on BUY)
    NSE_EXCHANGE_TXN_RATE: float = 0.0003503  # 0.03503% on option premium
    BSE_EXCHANGE_TXN_RATE: float = 0.000325
    SEBI_FEE_RATE: float = 0.000001
    IPFT_NSE_RATE: float = 0.000005  # ₹50 per crore on NSE options premium
    STAMP_DUTY_BUY_RATE: float = 0.00003  # 0.003% on BUY premium
    GST_RATE: float = 0.18


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = Field(default="paper")
    trading_mode: str = Field(default="paper")  # paper | live (live blocked until authorized)
    initial_capital_inr: float = Field(default=1000.0, gt=0)
    timezone: str = Field(default="Asia/Kolkata")
    global_kill_switch: bool = Field(default=False)
    live_trading_enabled: bool = Field(default=False)

    database_url: str = Field(
        default=f"sqlite:///{(PROJECT_ROOT / 'trading' / 'database' / 'trading_agent.db').as_posix()}"
    )

    primary_data_provider: str = Field(default="yfinance_nse_bse")
    market_data_stale_seconds: int = Field(default=900, ge=60)
    monitor_interval_seconds: int = Field(default=60, ge=15)
    enable_auto_monitor: bool = Field(default=True)

    # Risk defaults calibrated for beginner with ₹1,000 capital
    max_risk_per_trade_pct: float = Field(default=0.05, gt=0, le=0.25)  # 5% max risk (₹50 on ₹1,000)
    max_position_pct: float = Field(default=0.60, gt=0, le=1.0)  # ₹600 max single stock on ₹1,000
    max_portfolio_exposure_pct: float = Field(default=0.90, gt=0, le=1.0)  # keep >=10% cash buffer
    max_simultaneous_holdings: int = Field(default=3, ge=1, le=20)
    min_risk_reward_ratio: float = Field(default=1.5, ge=1.0)
    max_daily_loss_pct: float = Field(default=0.08, gt=0, le=0.5)
    min_avg_daily_volume: int = Field(default=100_000, ge=1_000)
    min_share_price_inr: float = Field(default=20.0, ge=1.0)  # Avoid penny stocks
    max_annualized_volatility: float = Field(default=0.65, gt=0)

    # Optional LLMs
    gemini_api_key: str = Field(default="")
    openai_api_key: str = Field(default="")
    anthropic_api_key: str = Field(default="")
    llm_model: str = Field(default="gemini-2.5-flash")

    # Optional Indian Broker APIs (never hardcoded; disabled by default)
    zerodha_api_key: str = Field(default="")
    zerodha_api_secret: str = Field(default="")
    zerodha_access_token: str = Field(default="")

    upstox_api_key: str = Field(default="")
    upstox_api_secret: str = Field(default="")
    upstox_access_token: str = Field(default="")

    angelone_api_key: str = Field(default="")
    angelone_client_id: str = Field(default="")
    angelone_pin: str = Field(default="")
    angelone_totp_secret: str = Field(default="")

    telegram_bot_token: str = Field(default="")
    telegram_chat_id: str = Field(default="")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
