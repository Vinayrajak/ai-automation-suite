"""Comprehensive automated tests for Indian Market AI Trading Agent (Section 18)."""

from __future__ import annotations

from datetime import date, datetime, timedelta
from unittest.mock import patch

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from trading.ai_agents import MultiAgentOrchestrator, get_glossary
from trading.backtesting import IndianBacktestEngine, StrategyName
from trading.broker_adapters import IndianBrokerRouter
from trading.config import IST
from trading.database import HoldingRecord, SessionLocal, SettingRecord, WalletRecord, init_db
from trading.market_data import (
    DataQuality,
    IndianMarketCalendar,
    IndianMarketDataEngine,
    MarketQuote,
    normalize_indian_symbol,
)
from trading.paper_trading import ExitMonitor, PaperOrderRequest, PaperTradingEngine
from trading.portfolio import PortfolioManager
from trading.risk_management import RiskManager, calculate_delivery_charges
from trading.technical_analysis import analyze_technicals


def _make_sample_ohlcv(days: int = 180, start_price: float = 300.0, trend: float = 0.001) -> pd.DataFrame:
    dates = pd.date_range("2026-01-01", periods=days, freq="B", tz=IST)
    rng = np.random.default_rng(42)
    rets = trend + rng.normal(0, 0.012, size=days)
    closes = start_price * np.cumprod(1.0 + rets)
    opens = np.roll(closes, 1)
    opens[0] = start_price
    highs = np.maximum(opens, closes) * (1.0 + rng.uniform(0.002, 0.015, size=days))
    lows = np.minimum(opens, closes) * (1.0 - rng.uniform(0.002, 0.015, size=days))
    vols = rng.integers(500_000, 2_500_000, size=days)
    return pd.DataFrame({"Open": opens, "High": highs, "Low": lows, "Close": closes, "Volume": vols}, index=dates)


@pytest.fixture(autouse=True)
def _clean_db(tmp_path, monkeypatch):
    """Use an isolated temporary SQLite database per test."""
    db_file = tmp_path / "test_trading.db"
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    import trading.database.db as db_mod
    import trading.portfolio.wallet as wallet_mod
    import trading.paper_trading.engine as paper_mod
    import trading.paper_trading.exit_monitor as exit_mod
    import backend.main as backend_mod

    test_engine = create_engine(f"sqlite:///{db_file.as_posix()}", connect_args={"check_same_thread": False}, future=True)
    test_session = sessionmaker(bind=test_engine, autoflush=False, autocommit=False, expire_on_commit=False)
    monkeypatch.setattr(db_mod, "engine", test_engine)
    monkeypatch.setattr(db_mod, "SessionLocal", test_session)
    monkeypatch.setattr(wallet_mod, "SessionLocal", test_session)
    monkeypatch.setattr(paper_mod, "SessionLocal", test_session)
    monkeypatch.setattr(exit_mod, "SessionLocal", test_session)
    monkeypatch.setattr(backend_mod, "SessionLocal", test_session)
    init_db(custom_engine=test_engine)
    yield


def test_1_symbol_normalization_and_calendar():
    assert normalize_indian_symbol("ITC") == ("ITC.NS", "ITC", "NSE")
    assert normalize_indian_symbol("BSE:RELIANCE") == ("RELIANCE.BO", "RELIANCE", "BSE")
    cal = IndianMarketCalendar()
    # Sunday -> CLOSED_WEEKEND
    sun = datetime(2026, 12, 6, 12, 0, tzinfo=IST)
    st = cal.get_session_status(sun)
    assert not st.is_market_open
    assert st.state.value == "CLOSED_WEEKEND"
    # Monday 10:30 IST -> OPEN
    mon = datetime(2026, 12, 7, 10, 30, tzinfo=IST)
    st_open = cal.get_session_status(mon)
    assert st_open.is_market_open
    assert st_open.state.value == "OPEN"
    # Republic Day holiday -> CLOSED_HOLIDAY
    hol = datetime(2026, 1, 26, 11, 0, tzinfo=IST)
    assert not cal.get_session_status(hol).is_market_open


def test_2_indian_delivery_charges_calculation():
    buy_ch = calculate_delivery_charges("BUY", 600.0, "NSE")
    assert buy_ch.stt == 0.60
    assert buy_ch.stamp_duty == 0.09
    assert buy_ch.dp_charge == 0.0
    assert buy_ch.net_cash_impact > 600.0

    sell_ch = calculate_delivery_charges("SELL", 600.0, "NSE")
    assert sell_ch.stt == 0.60
    assert sell_ch.stamp_duty == 0.0
    assert sell_ch.dp_charge == 15.93
    assert sell_ch.total_charges > buy_ch.total_charges
    assert sell_ch.net_cash_impact < 600.0


def test_3_technical_indicators_and_risk_position_sizing():
    df = _make_sample_ohlcv(180, start_price=300.0, trend=0.0015)
    tech = analyze_technicals("ITC.NS", df)
    assert tech.rsi_14 is not None and 0 <= tech.rsi_14 <= 100
    assert tech.atr_14 is not None and tech.atr_14 > 0
    assert tech.suggested_stop_loss is not None and tech.suggested_stop_loss < tech.last_close
    assert tech.suggested_target_1 is not None and tech.suggested_target_1 > tech.last_close

    rm = RiskManager()
    # Affordable stock ₹300 within ₹1,000 budget
    q_ok = MarketQuote(
        symbol="ITC.NS", ticker="ITC", exchange="NSE", company_name="ITC", sector="FMCG",
        source="test", data_quality=DataQuality.DELAYED, is_stale=False,
        fetched_at_ist="2026-12-07T10:30:00+05:30", data_timestamp_ist="2026-12-07T10:29:00+05:30",
        last_price=300.0, volume=1_500_000, avg_volume_20d=1_200_000,
    )
    res_ok = rm.evaluate_buy_trade(
        q_ok, stop_loss=282.0, target_1=335.0,
        total_capital=1000.0, available_cash=1000.0, current_invested_value=0.0, current_holdings_count=0,
    )
    assert res_ok.approved
    assert res_ok.suggested_quantity >= 1
    assert isinstance(res_ok.suggested_quantity, int)
    assert res_ok.estimated_investment_inr <= 1000.0

    # Unaffordable stock ₹2,500 on ₹1,000 budget -> VETOED
    q_exp = q_ok.model_copy(update={"symbol": "TCS.NS", "last_price": 2500.0})
    res_exp = rm.evaluate_buy_trade(
        q_exp, stop_loss=2350.0, target_1=2800.0,
        total_capital=1000.0, available_cash=1000.0, current_invested_value=0.0, current_holdings_count=0,
    )
    assert not res_exp.approved
    assert res_exp.suggested_quantity == 0

    # Penny stock ₹12 -> VETOED
    q_penny = q_ok.model_copy(update={"symbol": "PENNY.NS", "last_price": 12.0})
    res_penny = rm.evaluate_buy_trade(
        q_penny, stop_loss=10.5, target_1=16.0,
        total_capital=1000.0, available_cash=1000.0, current_invested_value=0.0, current_holdings_count=0,
    )
    assert not res_penny.approved

    # Low liquidity -> VETOED
    q_illiq = q_ok.model_copy(update={"avg_volume_20d": 5000, "volume": 5000})
    res_illiq = rm.evaluate_buy_trade(
        q_illiq, stop_loss=282.0, target_1=335.0,
        total_capital=1000.0, available_cash=1000.0, current_invested_value=0.0, current_holdings_count=0,
    )
    assert not res_illiq.approved


def test_4_stale_and_unavailable_data_detection():
    rm = RiskManager()
    q_stale = MarketQuote(
        symbol="ITC.NS", ticker="ITC", exchange="NSE", company_name="ITC", sector="FMCG",
        source="test", data_quality=DataQuality.STALE, is_stale=True, stale_reason="30 min old",
        fetched_at_ist="2026-12-07T10:30:00+05:30", last_price=300.0, avg_volume_20d=1_000_000,
    )
    res_stale = rm.evaluate_buy_trade(
        q_stale, stop_loss=280.0, target_1=340.0,
        total_capital=1000.0, available_cash=1000.0, current_invested_value=0.0, current_holdings_count=0,
    )
    assert not res_stale.approved

    q_unavail = q_stale.model_copy(update={"data_quality": DataQuality.UNAVAILABLE, "last_price": None})
    res_unavail = rm.evaluate_buy_trade(
        q_unavail, stop_loss=280.0, target_1=340.0,
        total_capital=1000.0, available_cash=1000.0, current_invested_value=0.0, current_holdings_count=0,
    )
    assert res_unavail.decision == "NO_TRADE"


def test_5_paper_trading_wallet_accounting_and_safety_guards():
    mock_eng = IndianMarketDataEngine()
    q_live = MarketQuote(
        symbol="ITC.NS", ticker="ITC", exchange="NSE", company_name="ITC Limited", sector="FMCG",
        source="MockFeed", data_quality=DataQuality.HISTORICAL_EOD, is_stale=False,
        fetched_at_ist="2026-12-06T18:00:00+05:30", data_timestamp_ist="2026-12-04T00:00:00+05:30",
        last_price=300.0, avg_volume_20d=2_000_000,
    )
    pm = PortfolioManager(market_engine=mock_eng)
    pe = PaperTradingEngine(market_engine=mock_eng)

    closed_session = IndianMarketCalendar().get_session_status(datetime(2026, 12, 6, 12, 0, tzinfo=IST))
    with patch.object(mock_eng, "get_quote", return_value=q_live), \
         patch.object(mock_eng, "get_session_status", return_value=closed_session):
        # Closed market without allow_eod_practice_fill must REJECT
        res_closed = pe.place_order(PaperOrderRequest(symbol="ITC.NS", side="BUY", quantity=1, allow_eod_practice_fill=False))
        assert not res_closed.accepted

        # Practice EOD fill with idempotency
        res_buy = pe.place_order(
            PaperOrderRequest(
                symbol="ITC.NS", side="BUY", quantity=2, stop_loss=280.0, target_1=330.0, target_2=350.0,
                idempotency_key="k1", allow_eod_practice_fill=True,
            )
        )
        assert res_buy.accepted
        assert res_buy.available_cash_after < 405.0

        # Duplicate order blocked
        res_dup = pe.place_order(PaperOrderRequest(symbol="ITC.NS", side="BUY", quantity=1, idempotency_key="k1", allow_eod_practice_fill=True))
        assert not res_dup.accepted and res_dup.status == "DUPLICATE"

        # Negative cash blocked (trying to buy 10 more shares on remaining ~₹399)
        res_over = pe.place_order(PaperOrderRequest(symbol="ITC.NS", side="BUY", quantity=10, allow_eod_practice_fill=True))
        assert not res_over.accepted

        # Short selling blocked (holding 2, trying to sell 5)
        res_short = pe.place_order(PaperOrderRequest(symbol="ITC.NS", side="SELL", quantity=5, allow_eod_practice_fill=True))
        assert not res_short.accepted

        # Increase capital ₹1,000 -> ₹2,000
        updated = pm.set_capital(2000.0)
        assert updated.total_capital == 2000.0
        assert updated.available_cash > 1300.0

        # Sell 2 shares at ₹330 (Target 1 hit!) -> positive realised P&L
        q_up = q_live.model_copy(update={"last_price": 330.0})
        with patch.object(mock_eng, "get_quote", return_value=q_up):
            res_sell = pe.place_order(PaperOrderRequest(symbol="ITC.NS", side="SELL", quantity=2, allow_eod_practice_fill=True))
            assert res_sell.accepted
            assert res_sell.realised_pnl > 0


def test_6_exit_monitor_stop_loss_and_targets():
    mock_eng = IndianMarketDataEngine()
    pe = PaperTradingEngine(market_engine=mock_eng)
    ex_mon = ExitMonitor(market_engine=mock_eng)
    df = _make_sample_ohlcv(120, start_price=300.0, trend=0.001)

    q_buy = MarketQuote(
        symbol="ITC.NS", ticker="ITC", exchange="NSE", company_name="ITC Limited", sector="FMCG",
        source="MockFeed", data_quality=DataQuality.HISTORICAL_EOD, is_stale=False,
        fetched_at_ist="2026-12-06T18:00:00+05:30", data_timestamp_ist="2026-12-04T00:00:00+05:30",
        last_price=300.0, avg_volume_20d=2_000_000,
    )
    with patch.object(mock_eng, "get_quote", return_value=q_buy), \
         patch.object(mock_eng, "get_ohlcv", return_value=(df, DataQuality.HISTORICAL_EOD, "2026-12-04", None)):
        pe.place_order(PaperOrderRequest(symbol="ITC.NS", side="BUY", quantity=2, stop_loss=285.0, target_1=320.0, target_2=340.0, allow_eod_practice_fill=True))

        # Stop-loss breached
        q_sl = q_buy.model_copy(update={"last_price": 280.0})
        with patch.object(mock_eng, "get_quote", return_value=q_sl):
            alerts = ex_mon.check_holdings(include_news=False)
            assert len(alerts) == 1
            assert alerts[0].action_recommendation == "SELL"

        # Target 1 reached -> PARTIAL SELL
        q_t1 = q_buy.model_copy(update={"last_price": 325.0})
        with patch.object(mock_eng, "get_quote", return_value=q_t1):
            alerts = ex_mon.check_holdings(include_news=False)
            assert alerts[0].action_recommendation == "PARTIAL SELL"


def test_7_backtesting_engine_with_charges_and_walk_forward():
    mock_eng = IndianMarketDataEngine()
    df = _make_sample_ohlcv(260, start_price=250.0, trend=0.0012)
    bt = IndianBacktestEngine(market_engine=mock_eng)
    with patch.object(mock_eng, "get_ohlcv", return_value=(df, DataQuality.HISTORICAL_EOD, "2026-12-04", None)):
        rep = bt.run_backtest("ITC.NS", strategy=StrategyName.EMA_CROSSOVER, period="1y", initial_capital=1000.0, persist=False)
        assert rep.initial_capital_inr == 1000.0
        assert len(rep.walk_forward_splits) == 2
        assert len(rep.equity_curve) == len(df)


def test_8_security_kill_switch_broker_lock_and_api_endpoints():
    from backend.main import app

    client = TestClient(app)
    r_health = client.get("/api/health")
    assert r_health.status_code == 200
    assert r_health.json()["mode"] == "paper"
    assert r_health.json()["live_trading_enabled"] is False

    # Activate kill switch -> blocks paper BUY
    r_ks = client.post("/api/settings/kill-switch", json={"active": True})
    assert r_ks.status_code == 200 and r_ks.json()["global_kill_switch"] is True

    r_buy = client.post("/api/paper/order", json={"symbol": "ITC.NS", "side": "BUY", "quantity": 1, "allow_eod_practice_fill": True})
    assert r_buy.status_code == 200
    assert r_buy.json()["accepted"] is False
    assert "kill switch" in r_buy.json()["message"].lower()

    # Broker preview always blocks live execution
    r_prev = client.post("/api/broker/preview", json={"broker": "zerodha", "symbol": "ITC.NS", "side": "BUY", "quantity": 1, "estimated_price": 300})
    assert r_prev.status_code == 200
    assert r_prev.json()["live_execution_blocked"] is True
    assert r_prev.json()["requires_human_approval"] is True

    # Glossary check
    r_gl = client.get("/api/glossary")
    assert r_gl.status_code == 200
    assert len(r_gl.json()["terms"]) >= 14
    assert len(get_glossary()) >= 14
    assert len(IndianBrokerRouter().get_broker_statuses()) >= 3


def test_9_multi_agent_orchestrator_and_frontend_bundle_serving():
    from backend.main import app
    from trading.market_data.providers import FundamentalSnapshot, IndexQuote, NewsItem

    mock_eng = IndianMarketDataEngine()
    df = _make_sample_ohlcv(220, start_price=280.0, trend=0.002)
    q = MarketQuote(
        symbol="ITC.NS", ticker="ITC", exchange="NSE", company_name="ITC Limited", sector="FMCG",
        source="MockFeed", data_quality=DataQuality.HISTORICAL_EOD, is_stale=False,
        fetched_at_ist="2026-12-06T19:00:00+05:30", data_timestamp_ist="2026-12-04T00:00:00+05:30",
        last_price=300.0, prev_close=295.0, change=5.0, change_pct=1.69, volume=2_500_000, avg_volume_20d=1_800_000,
    )
    fund = FundamentalSnapshot(
        symbol="ITC.NS", company_name="ITC Limited", sector="FMCG", pe_ratio=20.1, pb_ratio=5.0,
        eps_ttm=15.0, roe_pct=26.5, debt_to_equity=5.0, revenue_growth_pct=12.0, earnings_growth_pct=14.0,
        profit_margin_pct=24.0, operating_cash_flow_inr=1.5e11, fetched_at_ist="2026-12-06T19:00:00+05:30",
    )
    idx_res = {
        "benchmarks": [
            IndexQuote(symbol="^NSEI", name="NIFTY 50", exchange="NSE", source="Mock", data_quality=DataQuality.HISTORICAL_EOD, last_price=25698.9, change_pct=0.4)
        ],
        "sectors": [
            IndexQuote(symbol="^CNXFMCG", name="NIFTY FMCG", exchange="NSE", source="Mock", data_quality=DataQuality.HISTORICAL_EOD, last_price=49210.1, change_pct=0.6)
        ],
    }

    with patch.object(mock_eng, "get_quote", return_value=q), \
         patch.object(mock_eng, "get_ohlcv", return_value=(df, DataQuality.HISTORICAL_EOD, "2026-12-04T00:00:00+05:30", None)), \
         patch.object(mock_eng, "get_fundamentals", return_value=fund), \
         patch.object(mock_eng, "get_news", return_value=[NewsItem(title="ITC reports steady profit growth", publisher="Mint")]), \
         patch.object(mock_eng, "get_market_indices", return_value=idx_res):
        orch = MultiAgentOrchestrator(market_engine=mock_eng)
        rec = orch.analyze_stock("ITC.NS", total_capital=1000.0, available_cash=1000.0, include_news_rss=False, persist_reports=False)
        assert len(rec.agent_reports) == 6
        assert rec.simple_explanation
        assert rec.professional_analysis
        assert rec.signal in ("BUY", "WAIT", "HOLD", "SELL")

    client = TestClient(app)
    r_index = client.get("/")
    assert r_index.status_code == 200
    assert "BharatQuant AI" in r_index.text
    r_js = client.get("/assets/bundle.js")
    assert r_js.status_code == 200


def test_10_intraday_and_options_charges():
    from trading.risk_management import calculate_intraday_charges, calculate_options_buy_charges

    intra_buy = calculate_intraday_charges("BUY", 900.0, "NSE")
    intra_sell = calculate_intraday_charges("SELL", 900.0, "NSE")
    assert intra_buy.dp_charge == 0.0
    assert intra_sell.dp_charge == 0.0
    assert intra_buy.stt == 0.0
    assert intra_sell.stt > 0.0  # 0.025% on sell only

    opt_buy = calculate_options_buy_charges("BUY", 900.0, "NSE")
    opt_sell = calculate_options_buy_charges("SELL", 900.0, "NSE")
    assert opt_buy.brokerage == 20.0
    assert opt_buy.stt == 0.0
    assert opt_sell.stt == 0.90  # 0.1% on option sell premium


def test_11_intraday_5m_15m_60m_and_paper_execution():
    from trading.intraday import analyze_intraday_stock

    mock_eng = IndianMarketDataEngine()
    df_up = _make_sample_ohlcv(100, start_price=280.0, trend=0.004)
    q = MarketQuote(
        symbol="ITC.NS", ticker="ITC", exchange="NSE", company_name="ITC Limited", sector="FMCG",
        source="MockFeed", data_quality=DataQuality.DELAYED, is_stale=False,
        fetched_at_ist="2026-12-07T10:30:00+05:30", data_timestamp_ist="2026-12-07T10:29:00+05:30",
        last_price=float(df_up["Close"].iloc[-1]), avg_volume_20d=2_000_000,
    )
    with patch.object(mock_eng, "get_quote", return_value=q), \
         patch.object(mock_eng, "get_ohlcv", return_value=(df_up, DataQuality.DELAYED, "2026-12-07T10:29:00+05:30", None)):
        res = analyze_intraday_stock("ITC.NS", market_engine=mock_eng, available_cash=1000.0, total_capital=1000.0)
        assert len(res.timeframes) == 3
        assert res.trading_category in ("EQUITY INTRADAY BUY", "NO TRADE")
        assert res.investment_required_inr <= 1000.0

    # Paper trading intraday BUY + block naked option selling
    pe = PaperTradingEngine(market_engine=mock_eng)
    closed_session = IndianMarketCalendar().get_session_status(datetime(2026, 12, 6, 12, 0, tzinfo=IST))
    future_expiry = (date.today() + timedelta(days=14)).isoformat()
    with patch.object(mock_eng, "get_quote", return_value=q), \
         patch.object(mock_eng, "get_session_status", return_value=closed_session):
        r_intra = pe.place_order(
            PaperOrderRequest(
                symbol="ITC.NS", trade_category="EQUITY_INTRADAY", side="BUY", quantity=2,
                stop_loss=270.0, target_1=310.0, allow_eod_practice_fill=True,
            )
        )
        assert r_intra.accepted and r_intra.trade_category == "EQUITY_INTRADAY"

        # Naked option sell must be rejected
        r_naked_opt = pe.place_order(
            PaperOrderRequest(
                symbol="NIFTY", trade_category="OPTION_CALL_BUY", side="SELL", quantity=1, lot_size=75,
                option_type="CE", strike_price=25700, expiry_date=future_expiry, verified_option_premium=10.0,
                allow_eod_practice_fill=True,
            )
        )
        assert not r_naked_opt.accepted


def test_12_options_call_put_greeks_affordability_and_trend_rules():
    from trading.options import OptionChainQuote, analyze_option_opportunity

    mock_eng = IndianMarketDataEngine()
    df_bull = _make_sample_ohlcv(160, start_price=24000.0, trend=0.0025)
    df_bear = _make_sample_ohlcv(160, start_price=26000.0, trend=-0.003)
    future_expiry = (date.today() + timedelta(days=14)).isoformat()

    # 1. No live chain connected -> NO TRADE (never invents option premiums)
    with patch.object(mock_eng, "get_ohlcv", return_value=(df_bull, DataQuality.HISTORICAL_EOD, "2026-12-04", None)):
        no_chain = analyze_option_opportunity("NIFTY", direction="CALL", available_cash=1000.0, market_engine=mock_eng)
        assert not no_chain.is_actionable and not no_chain.verified_chain_connected
        assert no_chain.trading_category == "NO TRADE"

        # 2. Unaffordable NIFTY 75-lot @ ₹45 = ₹3,375 on ₹1,000 budget -> REJECTED
        q_exp = OptionChainQuote(
            underlying="NIFTY", option_type="CE", strike_price=25700, expiry_date=future_expiry,
            lot_size=75, ltp_premium=45.0, bid_price=44.5, ask_price=45.5,
            open_interest=500_000, volume=120_000, implied_volatility_pct=15.0,
        )
        unaff = analyze_option_opportunity(
            "NIFTY", direction="CALL", available_cash=1000.0, market_engine=mock_eng, verified_quote=q_exp
        )
        assert not unaff.is_actionable
        assert unaff.affordable_lots == 0

        # 3. PUT BUY rejected during UPTREND (never buy PUT on minor/non-bearish context)
        q_put = OptionChainQuote(
            underlying="NIFTY", option_type="PE", strike_price=25700, expiry_date=future_expiry,
            lot_size=75, ltp_premium=40.0, bid_price=39.5, ask_price=40.5,
            open_interest=500_000, volume=100_000, implied_volatility_pct=16.0,
        )
        put_in_bull = analyze_option_opportunity(
            "NIFTY", direction="PUT", available_cash=10000.0, market_engine=mock_eng, verified_quote=q_put
        )
        assert not put_in_bull.is_actionable

    # 4. Sustained downtrend -> PUT BUY approved when affordable & liquid
    with patch.object(mock_eng, "get_ohlcv", return_value=(df_bear, DataQuality.HISTORICAL_EOD, "2026-12-04", None)):
        spot_bear = float(df_bear["Close"].iloc[-1])
        q_put_ok = OptionChainQuote(
            underlying="NIFTY", option_type="PE", strike_price=round(spot_bear / 50) * 50, expiry_date=future_expiry,
            lot_size=75, ltp_premium=80.0, bid_price=79.5, ask_price=80.5,
            open_interest=800_000, volume=200_000, implied_volatility_pct=18.0,
        )
        put_ok = analyze_option_opportunity(
            "NIFTY", direction="PUT", available_cash=10000.0, market_engine=mock_eng, verified_quote=q_put_ok
        )
        assert put_ok.is_actionable
        assert put_ok.trading_category == "PUT OPTION BUY"
        assert put_ok.greeks is not None and put_ok.greeks.delta < 0


def test_13_unified_comparison_fallback_and_kill_switch():
    from trading.ai_agents import MultiCategoryComparisonEngine
    from trading.market_data.providers import FundamentalSnapshot, IndexQuote

    mock_eng = IndianMarketDataEngine()
    df_up = _make_sample_ohlcv(220, start_price=260.0, trend=0.002)
    q = MarketQuote(
        symbol="ITC.NS", ticker="ITC", exchange="NSE", company_name="ITC Limited", sector="FMCG",
        source="MockFeed", data_quality=DataQuality.DELAYED, is_stale=False,
        fetched_at_ist="2026-12-07T10:30:00+05:30", data_timestamp_ist="2026-12-07T10:29:00+05:30",
        last_price=float(df_up["Close"].iloc[-1]), avg_volume_20d=2_000_000,
    )
    fund = FundamentalSnapshot(
        symbol="ITC.NS", company_name="ITC Limited", sector="FMCG", pe_ratio=19.5, pb_ratio=4.8,
        eps_ttm=15.0, roe_pct=25.0, debt_to_equity=5.0, revenue_growth_pct=12.0, earnings_growth_pct=14.0,
        operating_cash_flow_inr=1.2e11, fetched_at_ist="2026-12-07T10:30:00+05:30",
    )
    idx_res = {
        "benchmarks": [IndexQuote(symbol="^NSEI", name="NIFTY 50", exchange="NSE", source="Mock", data_quality=DataQuality.DELAYED, last_price=25700.0, change_pct=0.5)],
        "sectors": [],
    }
    comp = MultiCategoryComparisonEngine(market_engine=mock_eng)
    with patch.object(mock_eng, "get_quote", return_value=q), \
         patch.object(mock_eng, "get_ohlcv", return_value=(df_up, DataQuality.DELAYED, "2026-12-07T10:29:00+05:30", None)), \
         patch.object(mock_eng, "get_fundamentals", return_value=fund), \
         patch.object(mock_eng, "get_news", return_value=[]), \
         patch.object(mock_eng, "get_market_indices", return_value=idx_res):
        res = comp.evaluate_all_modes(total_capital=1000.0, available_cash=1000.0, symbols=["ITC.NS"])
        assert res.fallback_triggered is True  # Options unavailable/unaffordable -> falls back cleanly
        assert res.best_opportunity.trading_category in ("EQUITY DELIVERY BUY", "EQUITY INTRADAY BUY", "NO TRADE")

        # With kill switch active -> must reject every opportunity
        res_ks = comp.evaluate_all_modes(total_capital=1000.0, available_cash=1000.0, symbols=["ITC.NS"], kill_switch_active=True)
        assert res_ks.best_opportunity.trading_category == "NO TRADE"


