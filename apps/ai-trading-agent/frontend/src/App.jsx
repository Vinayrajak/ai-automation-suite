import React, { useEffect, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Briefcase,
  Layers,
  Play,
  RefreshCw,
  Search,
  Settings as SettingsIcon,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import { api } from './api'
import MiniChart from './components/MiniChart'

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'modes', label: 'Trading Modes (All 3)', icon: Layers },
  { id: 'scanner', label: 'AI Stock Scanner', icon: Search },
  { id: 'portfolio', label: 'My Portfolio', icon: Briefcase },
  { id: 'research', label: 'AI Research (7 Agents)', icon: Bot },
  { id: 'paper', label: 'Paper Trading', icon: Wallet },
  { id: 'backtesting', label: 'Backtesting', icon: BarChart3 },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Settings & Brokers', icon: SettingsIcon },
  { id: 'glossary', label: 'Beginner Glossary', icon: BookOpen },
]

function fmtInr(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—'
  return `₹${Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function SignalBadge({ signal }) {
  const s = (signal || 'WAIT').toUpperCase()
  const cls = s === 'BUY' ? 'badge-green' : s === 'SELL' ? 'badge-red' : s === 'HOLD' ? 'badge-blue' : 'badge-amber'
  return <span className={`badge ${cls}`}>{s}</span>
}

export default function App() {
  const [tab, setTab] = useState('overview')
  const [health, setHealth] = useState(null)
  const [overview, setOverview] = useState(null)
  const [portfolio, setPortfolio] = useState(null)
  const [exits, setExits] = useState([])
  const [scanner, setScanner] = useState(null)
  const [scanning, setScanning] = useState(false)
  const [modesData, setModesData] = useState(null)
  const [modesLoading, setModesLoading] = useState(false)
  const [modeSubTab, setModeSubTab] = useState('best')

  const [researchSym, setResearchSym] = useState('ITC.NS')
  const [researchData, setResearchData] = useState(null)
  const [researching, setResearching] = useState(false)

  const [orderForm, setOrderForm] = useState({
    symbol: 'ITC.NS',
    trade_category: 'EQUITY_DELIVERY',
    side: 'BUY',
    quantity: 1,
    lot_size: 1,
    order_type: 'MARKET',
    limit_price: '',
    stop_loss: '',
    target_1: '',
    target_2: '',
    allow_eod_practice_fill: true,
  })
  const [orderMsg, setOrderMsg] = useState(null)

  const [capitalInput, setCapitalInput] = useState('1000')
  const [btForm, setBtForm] = useState({ symbol: 'ITC.NS', strategy: 'EMA_CROSSOVER', period: '2y', initial_capital_inr: 1000 })
  const [btResult, setBtResult] = useState(null)
  const [btCompare, setBtCompare] = useState(null)
  const [btLoading, setBtLoading] = useState(false)

  const [notifications, setNotifications] = useState([])
  const [appSettings, setAppSettings] = useState(null)
  const [glossary, setGlossary] = useState([])
  const [brokerPreview, setBrokerPreview] = useState(null)
  const [errorBanner, setErrorBanner] = useState('')
  const [autoSync, setAutoSync] = useState(true)
  const [syncCountdown, setSyncCountdown] = useState(30)
  const [lastSyncedIst, setLastSyncedIst] = useState('')

  async function loadCore(alsoEvaluateModes = false) {
    try {
      setErrorBanner('')
      const [h, ov, pf, notif, st, gl] = await Promise.all([
        api.health(),
        api.marketOverview(),
        api.portfolio(),
        api.notifications(),
        api.settings(),
        api.glossary(),
      ])
      setHealth(h)
      setOverview(ov)
      setPortfolio(pf)
      setCapitalInput(String(pf.summary.total_capital))
      setNotifications(notif.notifications || [])
      setAppSettings(st)
      setGlossary(gl.terms || [])
      setLastSyncedIst(h?.timestamp_ist || new Date().toLocaleTimeString('en-IN'))
      if (pf.summary.holdings?.length > 0) {
        const ex = await api.exitMonitor()
        setExits(ex.alerts || [])
      } else {
        setExits([])
      }
      if (alsoEvaluateModes) {
        const m = await api.evaluateTradingModes()
        setModesData(m)
      }
    } catch (e) {
      setErrorBanner(e.message)
    }
  }

  useEffect(() => {
    loadCore(true)
  }, [])

  useEffect(() => {
    if (!autoSync) return
    const timer = setInterval(() => {
      setSyncCountdown((prev) => {
        if (prev <= 1) {
          loadCore(Boolean(modesData))
          return 30
        }
        return prev - 1
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [autoSync, Boolean(modesData)])

  async function handleScan() {
    setScanning(true)
    setErrorBanner('')
    try {
      const res = await api.scanStocks(10)
      setScanner(res)
    } catch (e) {
      setErrorBanner(e.message)
    } finally {
      setScanning(false)
    }
  }

  async function handleEvaluateModes() {
    setModesLoading(true)
    setErrorBanner('')
    try {
      const res = await api.evaluateTradingModes()
      setModesData(res)
    } catch (e) {
      setErrorBanner(e.message)
    } finally {
      setModesLoading(false)
    }
  }

  function sendUnifiedToTicket(card) {
    const catMap = {
      'EQUITY DELIVERY BUY': 'EQUITY_DELIVERY',
      'EQUITY INTRADAY BUY': 'EQUITY_INTRADAY',
      'EQUITY INTRADAY SELL': 'EQUITY_INTRADAY',
      'CALL OPTION BUY': 'OPTION_CALL_BUY',
      'PUT OPTION BUY': 'OPTION_PUT_BUY',
    }
    const mappedCat = catMap[card.trading_category] || 'EQUITY_DELIVERY'
    setOrderForm((prev) => ({
      ...prev,
      symbol: card.symbol,
      trade_category: mappedCat,
      side: card.trading_category === 'EQUITY INTRADAY SELL' ? 'SELL' : 'BUY',
      quantity: Math.max(1, card.quantity_or_lots || 1),
      lot_size: card.lot_size || 1,
      stop_loss: card.stop_loss ? String(card.stop_loss) : '',
      target_1: card.targets?.[0] ? String(card.targets[0]) : '',
      target_2: card.targets?.[1] ? String(card.targets[1]) : '',
    }))
    setTab('paper')
  }

  async function handleResearch(sym = researchSym) {
    setResearching(true)
    setErrorBanner('')
    try {
      const res = await api.researchStock(sym)
      setResearchData(res)
      const rec = res.recommendation
      if (rec?.current_price) {
        setOrderForm((prev) => ({
          ...prev,
          symbol: rec.symbol,
          quantity: Math.max(1, rec.suggested_quantity || 1),
          stop_loss: rec.stop_loss ? String(rec.stop_loss) : '',
          target_1: rec.target_1 ? String(rec.target_1) : '',
          target_2: rec.target_2 ? String(rec.target_2) : '',
        }))
      }
    } catch (e) {
      setErrorBanner(e.message)
    } finally {
      setResearching(false)
    }
  }

  async function handlePlaceOrder(e) {
    e.preventDefault()
    setOrderMsg(null)
    try {
      const payload = {
        symbol: orderForm.symbol,
        trade_category: orderForm.trade_category,
        side: orderForm.side,
        quantity: Number(orderForm.quantity),
        lot_size: Number(orderForm.lot_size || 1),
        order_type: orderForm.order_type,
        limit_price: orderForm.limit_price ? Number(orderForm.limit_price) : null,
        stop_loss: orderForm.stop_loss ? Number(orderForm.stop_loss) : null,
        target_1: orderForm.target_1 ? Number(orderForm.target_1) : null,
        target_2: orderForm.target_2 ? Number(orderForm.target_2) : null,
        allow_eod_practice_fill: orderForm.allow_eod_practice_fill,
        idempotency_key: `ui-${orderForm.symbol}-${orderForm.trade_category}-${orderForm.side}-${Date.now()}`,
      }
      const res = await api.placePaperOrder(payload)
      setOrderMsg(res)
      await loadCore()
    } catch (err) {
      setOrderMsg({ accepted: false, status: 'ERROR', message: err.message })
    }
  }

  async function handleUpdateCapital() {
    try {
      await api.updateCapital(Number(capitalInput), 'Dashboard wallet capital update')
      await loadCore()
    } catch (e) {
      setErrorBanner(e.message)
    }
  }

  async function handleBacktest() {
    setBtLoading(true)
    setErrorBanner('')
    try {
      const res = await api.runBacktest({ ...btForm, initial_capital_inr: Number(btForm.initial_capital_inr) })
      setBtResult(res)
    } catch (e) {
      setErrorBanner(e.message)
    } finally {
      setBtLoading(false)
    }
  }

  async function handleCompareBacktest() {
    setBtLoading(true)
    setErrorBanner('')
    try {
      const res = await api.compareBacktests(btForm.symbol, btForm.period, Number(btForm.initial_capital_inr))
      setBtCompare(res.comparisons || [])
    } catch (e) {
      setErrorBanner(e.message)
    } finally {
      setBtLoading(false)
    }
  }

  async function handleKillSwitch(active) {
    await api.toggleKillSwitch(active)
    await loadCore()
  }

  async function handleRunMonitor() {
    await api.runMonitor()
    await loadCore()
  }

  const summary = portfolio?.summary
  const session = overview?.session
  const unreadCount = notifications.filter((n) => !n.is_read).length

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <h1>🇮🇳 BharatQuant AI</h1>
          <p>NSE/BSE Research &amp; Paper Trader</p>
        </div>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          return (
            <button key={item.id} className={`nav-btn ${tab === item.id ? 'active' : ''}`} onClick={() => setTab(item.id)}>
              <Icon size={16} />
              <span>{item.label}</span>
              {item.id === 'notifications' && unreadCount > 0 && (
                <span className="badge badge-red" style={{ marginLeft: 'auto', padding: '1px 7px' }}>{unreadCount}</span>
              )}
            </button>
          )
        })}
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className="badge badge-blue">PAPER MODE (₹{summary?.total_capital ?? 1000})</span>
            {session && (
              <span className={`badge ${session.is_market_open ? 'badge-green' : 'badge-amber'}`}>
                {session.session_label}
              </span>
            )}
            {health?.global_kill_switch && (
              <span className="badge badge-red"><ShieldAlert size={13} /> KILL SWITCH ACTIVE</span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button
              className={`btn ${autoSync ? 'btn-green' : ''}`}
              onClick={() => {
                setAutoSync(!autoSync)
                setSyncCountdown(30)
              }}
              title="Automatically syncs live market prices, portfolio P&L, and SELL exit alerts every 30 seconds"
            >
              {autoSync ? `LIVE AUTO-SYNC ON (${syncCountdown}s)` : 'AUTO-SYNC PAUSED'}
            </button>
            <span className="muted" style={{ fontSize: 12 }}>Synced: {lastSyncedIst || session?.current_time_ist || '—'}</span>
            <button className="btn" onClick={() => { setSyncCountdown(30); loadCore(true) }}><RefreshCw size={14} /> Sync Now</button>
          </div>
        </header>

        <main className="content">
          {errorBanner && (
            <div className="card" style={{ borderColor: '#ef4444', marginBottom: 16, background: 'rgba(239,68,68,0.1)' }}>
              <strong>Notice:</strong> {errorBanner}
            </div>
          )}

          {/* BIG PROMINENT SELL TRIGGER BANNER WHENEVER ANY HELD POSITION CROSSES TARGET OR STOP-LOSS */}
          {exits.filter((a) => ['SELL', 'PARTIAL SELL', 'REVISE STOP-LOSS'].includes(a.action_recommendation)).map((a) => (
            <div
              key={`big-sell-${a.symbol}-${a.trade_category}`}
              className="card"
              style={{
                marginBottom: 16,
                border: a.action_recommendation === 'SELL' ? '2px solid #ef4444' : '2px solid #10b981',
                background: a.action_recommendation === 'SELL' ? 'rgba(239,68,68,0.16)' : 'rgba(16,185,129,0.16)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 14,
              }}
            >
              <div>
                <div style={{ fontSize: 20, fontWeight: 800, color: a.action_recommendation === 'SELL' ? '#fca5a5' : '#6ee7b7' }}>
                  🚨 {a.action_recommendation} ALERT: {a.symbol} ({a.trade_category}) @ {fmtInr(a.current_price)}
                </div>
                <div style={{ fontSize: 14, marginTop: 4 }}>{a.why_explain_simple}</div>
                <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                  Crossed Trigger: {a.triggered_rules?.[0]} · Unrealised P&amp;L: {fmtInr(a.unrealised_pnl)} ({a.unrealised_pnl_pct}%)
                </div>
              </div>
              <button
                className={`btn ${a.action_recommendation === 'SELL' ? 'btn-red' : 'btn-green'}`}
                style={{ fontSize: 16, padding: '12px 20px', fontWeight: 800 }}
                onClick={() => {
                  const qtySell = a.action_recommendation === 'PARTIAL SELL' && a.quantity >= 2 ? Math.floor(a.quantity / 2) : a.quantity
                  setOrderForm((p) => ({
                    ...p,
                    symbol: a.symbol,
                    trade_category: a.trade_category || 'EQUITY_DELIVERY',
                    side: 'SELL',
                    quantity: qtySell,
                  }))
                  setTab('paper')
                }}
              >
                {a.action_recommendation} NOW ({a.symbol})
              </button>
            </div>
          ))}

          {/* 1. OVERVIEW */}
          {tab === 'overview' && (
            <div className="grid" style={{ gap: 16 }}>
              {modesData?.best_opportunity && (
                <div className="card" style={{ border: '2px solid #3b82f6', background: 'rgba(59,130,246,0.08)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <div className="card-title" style={{ color: '#93c5fd' }}>⚡ AI BEST OPPORTUNITY RIGHT NOW ({modesData.best_opportunity.trading_category})</div>
                      <div style={{ fontSize: 20, fontWeight: 800, marginTop: 2 }}>{modesData.best_opportunity.instrument_name}</div>
                      <div className="muted" style={{ fontSize: 12 }}>
                        Source: {modesData.best_opportunity.data_source} · {modesData.best_opportunity.data_quality} · {modesData.best_opportunity.data_timestamp_ist}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {modesData.best_opportunity.is_actionable && (
                        <button className="btn btn-green" onClick={() => sendUnifiedToTicket(modesData.best_opportunity)}>
                          Buy / Trade Ticket ({modesData.best_opportunity.quantity_or_lots} {modesData.best_opportunity.unit_label})
                        </button>
                      )}
                      <button className="btn" onClick={() => setTab('modes')}>Compare All 3 Modes</button>
                    </div>
                  </div>
                  <div className="grid grid-4" style={{ marginTop: 12 }}>
                    <div><div className="card-title">When &amp; Where to Buy</div><div><strong>{modesData.best_opportunity.entry_range}</strong> (Mon–Fri 09:15–15:30 IST)</div></div>
                    <div><div className="card-title">Qty / Investment</div><div><strong>{modesData.best_opportunity.quantity_or_lots}</strong> {modesData.best_opportunity.unit_label} ({fmtInr(modesData.best_opportunity.investment_required_inr)})</div></div>
                    <div><div className="card-title">Sell Cross Target (Profit)</div><div className="pos"><strong>Cross {modesData.best_opportunity.targets?.map((t) => fmtInr(t)).join(' / ') || '—'} → SELL</strong></div></div>
                    <div><div className="card-title">Stop-Loss Exit</div><div className="neg"><strong>Below {fmtInr(modesData.best_opportunity.stop_loss)} → SELL</strong></div></div>
                  </div>
                  <div className="hinglish-box" style={{ marginTop: 10 }}>{modesData.best_opportunity.simple_explanation}</div>
                </div>
              )}
              <div className="grid grid-4">
                <div className="card">
                  <div className="card-title">Total Capital (User Controlled)</div>
                  <div className="metric-val">{fmtInr(summary?.total_capital)}</div>
                  <div className="muted" style={{ fontSize: 12 }}>Cash Delivery Only · No F&amp;O</div>
                </div>
                <div className="card">
                  <div className="card-title">Available Cash</div>
                  <div className="metric-val pos">{fmtInr(summary?.available_cash)}</div>
                  <div className="muted" style={{ fontSize: 12 }}>Invested: {fmtInr(summary?.invested_amount)}</div>
                </div>
                <div className="card">
                  <div className="card-title">Portfolio Value</div>
                  <div className="metric-val">{fmtInr(summary?.current_portfolio_value)}</div>
                  <div className="muted" style={{ fontSize: 12 }}>Charges Paid: {fmtInr(summary?.total_brokerage_and_charges)}</div>
                </div>
                <div className="card">
                  <div className="card-title">Net P&amp;L (Unrealised + Realised)</div>
                  <div className={`metric-val ${(summary?.net_pnl ?? 0) >= 0 ? 'pos' : 'neg'}`}>
                    {fmtInr(summary?.net_pnl)} ({summary?.net_pnl_pct ?? 0}%)
                  </div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    Unrealised: {fmtInr(summary?.unrealised_pnl)} | Realised: {fmtInr(summary?.realised_pnl)}
                  </div>
                </div>
              </div>

              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <h3 style={{ margin: 0, fontSize: 16 }}>Indian Market Benchmarks (NSE / BSE)</h3>
                  <span className="muted" style={{ fontSize: 12 }}>Source: Yahoo Finance (Delayed/EOD Research Feed)</span>
                </div>
                <div className="grid grid-4">
                  {(overview?.benchmarks || []).map((b) => (
                    <div key={b.symbol} style={{ background: 'var(--bg)', padding: 12, borderRadius: 10, border: '1px solid var(--border)' }}>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{b.name} ({b.exchange})</div>
                      <div style={{ fontSize: 20, fontWeight: 700, margin: '4px 0' }}>{b.last_price ? b.last_price.toLocaleString('en-IN') : 'N/A'}</div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                        <span className={(b.change_pct ?? 0) >= 0 ? 'pos' : 'neg'}>
                          {b.change_pct !== null ? `${b.change_pct >= 0 ? '+' : ''}${b.change_pct}%` : '—'}
                        </span>
                        <span className="badge badge-blue" style={{ padding: '1px 6px', fontSize: 10 }}>{b.data_quality}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-2">
                <div className="card">
                  <h3 style={{ marginTop: 0, fontSize: 16 }}>Market Breadth &amp; Sentiment</h3>
                  {overview?.breadth ? (
                    <div>
                      <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>{overview.breadth.breadth_label}</div>
                      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13.5 }}>
                        <span className="pos"><TrendingUp size={14} /> Advances: {overview.breadth.advances}</span>
                        <span className="neg"><TrendingDown size={14} /> Declines: {overview.breadth.declines}</span>
                        <span className="muted">Unchanged: {overview.breadth.unchanged}</span>
                        <span>A/D Ratio: <strong>{overview.breadth.advance_decline_ratio ?? '—'}</strong></span>
                      </div>
                    </div>
                  ) : <div className="muted">Loading breadth...</div>}
                </div>

                <div className="card">
                  <h3 style={{ marginTop: 0, fontSize: 16 }}>Sector Indices</h3>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {(overview?.sectors || []).map((s) => (
                      <div key={s.symbol} style={{ background: 'var(--bg)', padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border)', fontSize: 12 }}>
                        <strong>{s.name}</strong>{' '}
                        <span className={(s.change_pct ?? 0) >= 0 ? 'pos' : 'neg'}>
                          {s.change_pct !== null ? `${s.change_pct >= 0 ? '+' : ''}${s.change_pct}%` : '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 1B. TRADING MODES (EQUITY DELIVERY + INTRADAY + OPTIONS CALL/PUT + AI BEST) */}
          {tab === 'modes' && (
            <div className="grid" style={{ gap: 16 }}>
              <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 18 }}>Multi-Category Trading Mode Engine</h2>
                  <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
                    Compares Equity Delivery, Equity Intraday (5m/15m/60m), Options CALL, and Options PUT within ₹{summary?.available_cash ?? 1000} cash (zero leverage).
                  </p>
                </div>
                <button className="btn btn-primary" onClick={handleEvaluateModes} disabled={modesLoading}>
                  <Play size={14} /> {modesLoading ? 'Evaluating All 3 Categories...' : 'Evaluate All Trading Modes'}
                </button>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {[
                  { id: 'best', label: 'AI Best Opportunity' },
                  { id: 'delivery', label: 'Equity Delivery' },
                  { id: 'intraday', label: 'Equity Intraday' },
                  { id: 'call', label: 'Options CALL' },
                  { id: 'put', label: 'Options PUT' },
                ].map((sub) => (
                  <button
                    key={sub.id}
                    className={`btn ${modeSubTab === sub.id ? 'btn-primary' : ''}`}
                    onClick={() => setModeSubTab(sub.id)}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>

              {modesData && (() => {
                const renderCard = (c, idx) => (
                  <div key={`${c.symbol}-${c.trading_category}-${idx}`} className="card" style={{ borderColor: c.is_actionable ? '#10b981' : 'var(--border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                      <div>
                        <strong style={{ fontSize: 16 }}>{c.instrument_name}</strong>
                        <div className="muted" style={{ fontSize: 12 }}>{c.exchange} · {c.data_source} · {c.data_quality} · {c.data_timestamp_ist}</div>
                      </div>
                      <span className={`badge ${c.is_actionable ? 'badge-green' : 'badge-amber'}`}>{c.trading_category}</span>
                    </div>

                    <div className="grid grid-4" style={{ marginBottom: 10 }}>
                      <div><div className="card-title">Entry Price</div><div>{c.entry_range || fmtInr(c.entry_price)}</div></div>
                      <div><div className="card-title">Qty / Lots</div><div><strong>{c.quantity_or_lots}</strong> {c.unit_label} (Lot {c.lot_size})</div></div>
                      <div><div className="card-title">Investment Req.</div><div>{fmtInr(c.investment_required_inr)}</div></div>
                      <div><div className="card-title">Confidence</div><div><strong>{c.confidence_score}</strong>/100</div></div>
                      <div><div className="card-title">Stop-Loss</div><div className="neg">{fmtInr(c.stop_loss)}</div></div>
                      <div><div className="card-title">Targets</div><div className="pos">{c.targets?.length ? c.targets.map((t) => fmtInr(t)).join(' / ') : '—'}</div></div>
                      <div><div className="card-title">Max Planned Loss</div><div className="neg">{fmtInr(c.max_loss_inr)}</div></div>
                      <div><div className="card-title">Est. Charges</div><div>{fmtInr(c.estimated_charges_inr)}</div></div>
                      {c.expiry_date && <div><div className="card-title">Option Expiry</div><div>{c.expiry_date} (Strike {c.strike_price})</div></div>}
                    </div>

                    <div className="hinglish-box" style={{ marginBottom: 8 }}>{c.simple_explanation}</div>
                    <div className="explain-box" style={{ marginBottom: 8 }}>{c.professional_analysis}</div>
                    {c.risks_and_rejections?.length > 0 && (
                      <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
                        <strong>Risks / Checks:</strong> {c.risks_and_rejections.join(' | ')}
                      </div>
                    )}
                    {c.is_actionable && (
                      <button className="btn btn-green" onClick={() => sendUnifiedToTicket(c)}>
                        Send to Paper Order Ticket ({c.trading_category})
                      </button>
                    )}
                  </div>
                )

                const list =
                  modeSubTab === 'best'
                    ? [modesData.best_opportunity]
                    : modeSubTab === 'delivery'
                    ? modesData.equity_delivery_candidates
                    : modeSubTab === 'intraday'
                    ? modesData.equity_intraday_candidates
                    : modeSubTab === 'call'
                    ? modesData.call_option_analysis
                    : modesData.put_option_analysis

                return (
                  <div className="grid" style={{ gap: 14 }}>
                    <div className="card" style={{ borderColor: modesData.best_opportunity?.is_actionable ? '#3b82f6' : '#f59e0b' }}>
                      <strong>Market Outlook: {modesData.market_outlook}</strong> · {modesData.agent_synthesis_note}
                    </div>
                    {list.map((c, i) => renderCard(c, i))}
                  </div>
                )
              })()}
            </div>
          )}

          {/* 2. AI STOCK SCANNER */}
          {tab === 'scanner' && (
            <div className="grid" style={{ gap: 16 }}>
              <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 18 }}>Automatic NSE/BSE AI Stock Scanner</h2>
                  <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
                    Evaluates liquidity, fundamentals, technicals, quant OOS robustness, and your ₹{summary?.available_cash ?? 1000} cash budget.
                  </p>
                </div>
                <button className="btn btn-primary" onClick={handleScan} disabled={scanning}>
                  <Play size={14} /> {scanning ? 'Scanning 25 NSE Stocks...' : 'Run AI Stock Scan'}
                </button>
              </div>

              {scanner && (
                <>
                  <div className="card" style={{ borderColor: scanner.actionable_count > 0 ? '#10b981' : '#f59e0b' }}>
                    <strong>{scanner.overall_guidance}:</strong> {scanner.message}{' '}
                    <span className="muted" style={{ fontSize: 12 }}>({scanner.timestamp_ist})</span>
                  </div>

                  <div className="card table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Rank</th>
                          <th>Company / Symbol</th>
                          <th>Price</th>
                          <th>Signal</th>
                          <th>Entry Range</th>
                          <th>Stop-Loss</th>
                          <th>Targets</th>
                          <th>R:R</th>
                          <th>Qty (₹ Budget)</th>
                          <th>Conf.</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {scanner.shortlist.map((item) => (
                          <tr key={item.symbol}>
                            <td>#{item.rank}</td>
                            <td>
                              <strong>{item.symbol}</strong>
                              <div className="muted" style={{ fontSize: 11 }}>{item.company_name}</div>
                            </td>
                            <td>{fmtInr(item.latest_verified_price)}</td>
                            <td>
                              <SignalBadge signal={item.ai_recommendation} />
                              <div className="muted" style={{ fontSize: 10.5 }}>{item.candidate_status}</div>
                            </td>
                            <td>{item.suggested_entry_range}</td>
                            <td>{fmtInr(item.suggested_stop_loss)}</td>
                            <td>{item.target_prices.map((t) => fmtInr(t)).join(' / ') || '—'}</td>
                            <td>{item.risk_reward_ratio ? `1:${item.risk_reward_ratio}` : '—'}</td>
                            <td>{item.suggested_quantity} ({fmtInr(item.estimated_investment_inr)})</td>
                            <td><strong>{item.confidence_score}</strong>/100</td>
                            <td>
                              <button
                                className="btn"
                                onClick={() => {
                                  setResearchSym(item.symbol)
                                  setTab('research')
                                  handleResearch(item.symbol)
                                }}
                              >
                                Inspect 7 Agents
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {/* 3. MY PORTFOLIO & EXIT MONITOR */}
          {tab === 'portfolio' && (
            <div className="grid" style={{ gap: 16 }}>
              <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 18 }}>My INR Portfolio &amp; Capital Control</h2>
                  <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
                    Adjust your investment capital anytime (e.g. ₹1,000 to ₹2,000) — position sizing adapts automatically.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input className="input" type="number" min="100" step="100" value={capitalInput} onChange={(e) => setCapitalInput(e.target.value)} style={{ width: 130 }} />
                  <button className="btn btn-primary" onClick={handleUpdateCapital}>Update Capital (INR)</button>
                </div>
              </div>

              <div className="card table-wrap">
                <h3 style={{ marginTop: 0 }}>Current Holdings (Paper Mode)</h3>
                {summary?.holdings?.length ? (
                  <table>
                    <thead>
                      <tr>
                        <th>Symbol</th>
                        <th>Qty</th>
                        <th>Avg Buy</th>
                        <th>Current Price</th>
                        <th>Invested</th>
                        <th>Current Value</th>
                        <th>Unrealised P&amp;L</th>
                        <th>Stop-Loss</th>
                        <th>Target 1 / 2</th>
                        <th>Quick Exit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.holdings.map((h) => (
                        <tr key={`${h.symbol}-${h.trade_category}`}>
                          <td>
                            <strong>{h.symbol}</strong>
                            <div className="muted" style={{ fontSize: 11 }}>{h.company_name} · <span className="badge badge-blue" style={{ padding: '1px 5px', fontSize: 10 }}>{h.trade_category}</span></div>
                          </td>
                          <td>{h.quantity}</td>
                          <td>{fmtInr(h.avg_buy_price)}</td>
                          <td>{fmtInr(h.current_price)}</td>
                          <td>{fmtInr(h.invested_value)}</td>
                          <td>{fmtInr(h.current_value)}</td>
                          <td className={h.unrealised_pnl >= 0 ? 'pos' : 'neg'}>
                            {fmtInr(h.unrealised_pnl)} ({h.unrealised_pnl_pct}%)
                          </td>
                          <td>{fmtInr(h.stop_loss)}</td>
                          <td>{fmtInr(h.target_1)} / {fmtInr(h.target_2)}</td>
                          <td>
                            <button
                              className="btn btn-red"
                              onClick={() => {
                                setOrderForm((p) => ({
                                  ...p,
                                  symbol: h.symbol,
                                  trade_category: h.trade_category || 'EQUITY_DELIVERY',
                                  side: 'SELL',
                                  quantity: h.quantity,
                                }))
                                setTab('paper')
                              }}
                            >
                              Prepare Sell
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="muted">No open holdings yet. Use AI Scanner or Research to evaluate an opportunity.</p>
                )}
              </div>

              <div className="card">
                <h3 style={{ marginTop: 0 }}>Sell &amp; Exit Monitoring Alerts</h3>
                {exits.length === 0 ? (
                  <p className="muted">No open positions to monitor. Once you buy a stock in Paper Trading, AI tracks stop-loss, targets, trend &amp; negative news here.</p>
                ) : (
                  <div className="grid" style={{ gap: 12 }}>
                    {exits.map((a) => (
                      <div key={a.symbol} className="card" style={{ background: 'var(--bg)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                          <strong>{a.symbol} ({a.company_name})</strong>
                          <SignalBadge signal={a.action_recommendation} />
                        </div>
                        <div className="hinglish-box" style={{ marginBottom: 8 }}>{a.why_explain_simple}</div>
                        <div className="explain-box" style={{ marginBottom: 6 }}>{a.why_explain_pro}</div>
                        <div className="muted" style={{ fontSize: 11.5 }}>{a.stop_loss_disclaimer}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 4. AI RESEARCH (7 AGENTS) */}
          {tab === 'research' && (
            <div className="grid" style={{ gap: 16 }}>
              <div className="card" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  className="input"
                  value={researchSym}
                  onChange={(e) => setResearchSym(e.target.value)}
                  placeholder="Enter NSE/BSE symbol e.g. ITC.NS, SBIN.NS, TCS.NS"
                  style={{ minWidth: 260 }}
                />
                <button className="btn btn-primary" onClick={() => handleResearch(researchSym)} disabled={researching}>
                  <Bot size={15} /> {researching ? 'Running 7 AI Agents...' : 'Analyze with 7 AI Agents'}
                </button>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {['ITC.NS', 'SBIN.NS', 'NTPC.NS', 'BEL.NS', 'TCS.NS'].map((s) => (
                    <button key={s} className="btn" onClick={() => { setResearchSym(s); handleResearch(s) }}>{s}</button>
                  ))}
                </div>
              </div>

              {researchData?.recommendation && (() => {
                const r = researchData.recommendation
                return (
                  <>
                    <div className="grid grid-2">
                      <div className="card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <h2 style={{ margin: 0 }}>{r.stock_name} ({r.symbol})</h2>
                            <div className="muted" style={{ fontSize: 12 }}>
                              {r.exchange} · {r.data_source} · {r.data_quality} · {r.data_timestamp_ist}
                            </div>
                          </div>
                          <SignalBadge signal={r.signal} />
                        </div>

                        <div className="grid grid-3" style={{ marginTop: 14 }}>
                          <div><div className="card-title">Current Price</div><div className="metric-val">{fmtInr(r.current_price)}</div></div>
                          <div><div className="card-title">Suggested Qty</div><div className="metric-val">{r.suggested_quantity} shares</div></div>
                          <div><div className="card-title">Confidence</div><div className="metric-val">{r.confidence_score}/100</div></div>
                          <div><div className="card-title">Entry Range</div><div>{fmtInr(r.suggested_entry_low)} – {fmtInr(r.suggested_entry_high)}</div></div>
                          <div><div className="card-title">Stop Loss</div><div className="neg">{fmtInr(r.stop_loss)}</div></div>
                          <div><div className="card-title">Targets (T1 / T2)</div><div className="pos">{fmtInr(r.target_1)} / {fmtInr(r.target_2)}</div></div>
                          <div><div className="card-title">Est. Investment</div><div>{fmtInr(r.estimated_investment_inr)}</div></div>
                          <div><div className="card-title">Max Planned Loss</div><div className="neg">{fmtInr(r.max_planned_loss_inr)}</div></div>
                          <div><div className="card-title">Risk / Reward</div><div>{r.risk_reward_ratio ? `1:${r.risk_reward_ratio}` : '—'}</div></div>
                        </div>

                        <div style={{ marginTop: 14, display: 'flex', gap: 10 }}>
                          <button className="btn btn-green" onClick={() => setTab('paper')}>
                            Send to Paper Trade Order Ticket
                          </button>
                        </div>
                      </div>

                      <div className="card">
                        <h3 style={{ marginTop: 0 }}>6-Month Price Trend (IST EOD/Delayed)</h3>
                        <MiniChart data={researchData.chart} xKey="date" yKey="close" />
                      </div>
                    </div>

                    <div className="grid grid-2">
                      <div className="hinglish-box">
                        <strong>Simple Beginner Explanation (English / Hinglish):</strong>
                        <p style={{ margin: '6px 0 0' }}>{r.simple_explanation}</p>
                      </div>
                      <div className="explain-box">
                        <strong>Professional Quant &amp; Technical Analysis:</strong>
                        <p style={{ margin: '6px 0 0' }}>{r.professional_analysis}</p>
                      </div>
                    </div>

                    <div className="grid grid-3">
                      {r.agent_reports.map((ag) => (
                        <div key={ag.agent_name} className="card">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                            <strong style={{ fontSize: 13.5 }}>{ag.agent_name}</strong>
                            <span className={`badge ${ag.stance === 'BULLISH' || ag.stance === 'APPROVED' ? 'badge-green' : ag.stance === 'BEARISH' || ag.stance === 'REJECTED' ? 'badge-red' : 'badge-amber'}`}>
                              {ag.stance} ({ag.confidence})
                            </span>
                          </div>
                          <p className="muted" style={{ fontSize: 12.5, margin: '6px 0' }}>{ag.summary}</p>
                          {ag.supporting_points?.length > 0 && (
                            <ul style={{ margin: '4px 0', paddingLeft: 16, fontSize: 12, color: '#34d399' }}>
                              {ag.supporting_points.slice(0, 3).map((pt, i) => <li key={i}>{pt}</li>)}
                            </ul>
                          )}
                          {ag.opposing_points?.length > 0 && (
                            <ul style={{ margin: '4px 0', paddingLeft: 16, fontSize: 12, color: '#f87171' }}>
                              {ag.opposing_points.slice(0, 3).map((pt, i) => <li key={i}>{pt}</li>)}
                            </ul>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                )
              })()}
            </div>
          )}

          {/* 5. PAPER TRADING */}
          {tab === 'paper' && (
            <div className="grid" style={{ gap: 16 }}>
              <div className="grid grid-2">
                <div className="card">
                  <h2 style={{ marginTop: 0, fontSize: 18 }}>Paper Order Ticket (Virtual ₹{summary?.available_cash ?? 1000} Cash)</h2>
                  <form onSubmit={handlePlaceOrder} className="grid" style={{ gap: 10 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                      <div>
                        <label className="card-title">Trading Category</label>
                        <select style={{ width: '100%' }} value={orderForm.trade_category} onChange={(e) => setOrderForm({ ...orderForm, trade_category: e.target.value })}>
                          <option value="EQUITY_DELIVERY">Equity Delivery</option>
                          <option value="EQUITY_INTRADAY">Equity Intraday (Cash)</option>
                          <option value="OPTION_CALL_BUY">Options CALL BUY</option>
                          <option value="OPTION_PUT_BUY">Options PUT BUY</option>
                        </select>
                      </div>
                      <div>
                        <label className="card-title">Symbol (NSE/BSE)</label>
                        <input className="input" style={{ width: '100%' }} value={orderForm.symbol} onChange={(e) => setOrderForm({ ...orderForm, symbol: e.target.value })} required />
                      </div>
                      <div>
                        <label className="card-title">Side (No Naked Shorts)</label>
                        <select style={{ width: '100%' }} value={orderForm.side} onChange={(e) => setOrderForm({ ...orderForm, side: e.target.value })}>
                          <option value="BUY">BUY</option>
                          <option value="SELL">SELL (Exit Holding)</option>
                        </select>
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                      <div>
                        <label className="card-title">Whole Quantity</label>
                        <input className="input" type="number" min="1" step="1" style={{ width: '100%' }} value={orderForm.quantity} onChange={(e) => setOrderForm({ ...orderForm, quantity: e.target.value })} required />
                      </div>
                      <div>
                        <label className="card-title">Order Type</label>
                        <select style={{ width: '100%' }} value={orderForm.order_type} onChange={(e) => setOrderForm({ ...orderForm, order_type: e.target.value })}>
                          <option value="MARKET">MARKET</option>
                          <option value="LIMIT">LIMIT</option>
                        </select>
                      </div>
                      <div>
                        <label className="card-title">Limit Price (Optional)</label>
                        <input className="input" type="number" step="0.05" style={{ width: '100%' }} value={orderForm.limit_price} onChange={(e) => setOrderForm({ ...orderForm, limit_price: e.target.value })} disabled={orderForm.order_type !== 'LIMIT'} />
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                      <div>
                        <label className="card-title">Stop Loss (₹)</label>
                        <input className="input" type="number" step="0.05" style={{ width: '100%' }} value={orderForm.stop_loss} onChange={(e) => setOrderForm({ ...orderForm, stop_loss: e.target.value })} />
                      </div>
                      <div>
                        <label className="card-title">Target 1 (₹)</label>
                        <input className="input" type="number" step="0.05" style={{ width: '100%' }} value={orderForm.target_1} onChange={(e) => setOrderForm({ ...orderForm, target_1: e.target.value })} />
                      </div>
                      <div>
                        <label className="card-title">Target 2 (₹)</label>
                        <input className="input" type="number" step="0.05" style={{ width: '100%' }} value={orderForm.target_2} onChange={(e) => setOrderForm({ ...orderForm, target_2: e.target.value })} />
                      </div>
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--muted)' }}>
                      <input type="checkbox" checked={orderForm.allow_eod_practice_fill} onChange={(e) => setOrderForm({ ...orderForm, allow_eod_practice_fill: e.target.checked })} />
                      Allow clearly labelled EOD Practice Fill when NSE/BSE is closed
                    </label>
                    <button type="submit" className={`btn ${orderForm.side === 'BUY' ? 'btn-green' : 'btn-red'}`}>
                      Submit Paper {orderForm.side} Order
                    </button>
                  </form>
                  {orderMsg && (
                    <div className="card" style={{ marginTop: 12, borderColor: orderMsg.accepted ? '#10b981' : '#ef4444', background: 'var(--bg)' }}>
                      <strong>{orderMsg.status}:</strong> {orderMsg.message}
                      {orderMsg.charges_total > 0 && <div className="muted" style={{ fontSize: 12 }}>Indian Statutory Charges: {fmtInr(orderMsg.charges_total)} | Slippage: {fmtInr(orderMsg.slippage_cost)}</div>}
                    </div>
                  )}
                </div>

                <div className="card">
                  <h3 style={{ marginTop: 0 }}>Recent Paper Orders</h3>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr><th>Symbol</th><th>Side</th><th>Qty</th><th>Price</th><th>Charges</th><th>Status</th></tr>
                      </thead>
                      <tbody>
                        {(portfolio?.orders || []).map((o) => (
                          <tr key={o.id}>
                            <td><strong>{o.symbol}</strong><div className="muted" style={{ fontSize: 10 }}>{o.trade_category}</div></td>
                            <td className={o.side === 'BUY' ? 'pos' : 'neg'}>{o.side}</td>
                            <td>{o.quantity}</td>
                            <td>{fmtInr(o.executed_price)}</td>
                            <td>{fmtInr(o.charges_total)}</td>
                            <td><span className="badge badge-blue">{o.status}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="card table-wrap">
                <h3 style={{ marginTop: 0 }}>Wallet Transaction Ledger</h3>
                <table>
                  <thead>
                    <tr><th>Type</th><th>Symbol</th><th>Amount</th><th>Balance After</th><th>Description</th><th>Time</th></tr>
                  </thead>
                  <tbody>
                    {(portfolio?.transactions || []).map((t) => (
                      <tr key={t.id}>
                        <td><strong>{t.tx_type}</strong></td>
                        <td>{t.symbol || '—'}</td>
                        <td>{fmtInr(t.amount)}</td>
                        <td>{fmtInr(t.balance_after)}</td>
                        <td>{t.description}</td>
                        <td className="muted">{t.created_at}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 6. BACKTESTING */}
          {tab === 'backtesting' && (
            <div className="grid" style={{ gap: 16 }}>
              <div className="card" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
                <div>
                  <label className="card-title">Symbol</label>
                  <input className="input" value={btForm.symbol} onChange={(e) => setBtForm({ ...btForm, symbol: e.target.value })} />
                </div>
                <div>
                  <label className="card-title">Strategy</label>
                  <select value={btForm.strategy} onChange={(e) => setBtForm({ ...btForm, strategy: e.target.value })}>
                    <option value="EMA_CROSSOVER">EMA 10/30 Crossover</option>
                    <option value="RSI_MEAN_REVERSION">RSI Mean Reversion</option>
                    <option value="DONCHIAN_BREAKOUT">20D Donchian Breakout</option>
                    <option value="SMA_TREND_FILTER">SMA 20/50 Trend Filter</option>
                  </select>
                </div>
                <div>
                  <label className="card-title">History</label>
                  <select value={btForm.period} onChange={(e) => setBtForm({ ...btForm, period: e.target.value })}>
                    <option value="1y">1 Year</option>
                    <option value="2y">2 Years</option>
                    <option value="5y">5 Years</option>
                  </select>
                </div>
                <div>
                  <label className="card-title">Capital (INR)</label>
                  <input className="input" type="number" min="100" value={btForm.initial_capital_inr} onChange={(e) => setBtForm({ ...btForm, initial_capital_inr: e.target.value })} style={{ width: 110 }} />
                </div>
                <button className="btn btn-primary" onClick={handleBacktest} disabled={btLoading}>Run Backtest</button>
                <button className="btn" onClick={handleCompareBacktest} disabled={btLoading}>Compare All 4 Strategies</button>
              </div>

              {btResult && (
                <>
                  <div className="grid grid-4">
                    <div className="card"><div className="card-title">Final Equity</div><div className="metric-val">{fmtInr(btResult.final_equity_inr)}</div></div>
                    <div className="card"><div className="card-title">Total Return / Net</div><div className={`metric-val ${btResult.net_profit_inr >= 0 ? 'pos' : 'neg'}`}>{btResult.total_return_pct}% ({fmtInr(btResult.net_profit_inr)})</div></div>
                    <div className="card"><div className="card-title">Max Drawdown</div><div className="metric-val neg">-{btResult.max_drawdown_pct}%</div></div>
                    <div className="card"><div className="card-title">Win Rate / Trades</div><div className="metric-val">{btResult.win_rate_pct}% ({btResult.num_trades})</div></div>
                    <div className="card"><div className="card-title">Total Indian Charges</div><div>{fmtInr(btResult.total_charges_inr)}</div></div>
                    <div className="card"><div className="card-title">Sharpe Ratio</div><div>{btResult.sharpe_ratio ?? '—'}</div></div>
                    <div className="card"><div className="card-title">Profit Factor</div><div>{btResult.profit_factor ?? '—'}</div></div>
                    <div className="card"><div className="card-title">vectorbt Ref Return</div><div>{btResult.vectorbt_reference_return_pct ?? '—'}%</div></div>
                  </div>

                  {btResult.warnings?.length > 0 && (
                    <div className="card" style={{ borderColor: '#f59e0b' }}>
                      {btResult.warnings.map((w, i) => <div key={i}><AlertTriangle size={14} /> {w}</div>)}
                    </div>
                  )}

                  <div className="card">
                    <h3 style={{ marginTop: 0 }}>Equity Curve (Whole-Share INR After Indian Taxes &amp; Slippage)</h3>
                    <MiniChart data={btResult.equity_curve} xKey="date" yKey="equity" color="#10b981" />
                    <p className="muted" style={{ fontSize: 11.5, marginTop: 8 }}>{btResult.disclaimer}</p>
                  </div>

                  <div className="card table-wrap">
                    <h3 style={{ marginTop: 0 }}>Walk-Forward Validation (In-Sample vs Out-of-Sample)</h3>
                    <table>
                      <thead><tr><th>Fold</th><th>Period</th><th>Return %</th><th>Net Profit</th><th>Win Rate</th><th>Trades</th><th>Max DD</th></tr></thead>
                      <tbody>
                        {btResult.walk_forward_splits.map((wf) => (
                          <tr key={wf.fold_label}>
                            <td><strong>{wf.fold_label}</strong></td>
                            <td>{wf.period_start} → {wf.period_end}</td>
                            <td className={wf.total_return_pct >= 0 ? 'pos' : 'neg'}>{wf.total_return_pct}%</td>
                            <td>{fmtInr(wf.net_profit_inr)}</td>
                            <td>{wf.win_rate_pct}%</td>
                            <td>{wf.num_trades}</td>
                            <td>-{wf.max_drawdown_pct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {btCompare && (
                <div className="card table-wrap">
                  <h3 style={{ marginTop: 0 }}>Strategy Comparison ({btForm.symbol}, ₹{btForm.initial_capital_inr})</h3>
                  <table>
                    <thead><tr><th>Strategy</th><th>Return %</th><th>Net Profit</th><th>Max DD</th><th>Win Rate</th><th>Sharpe</th><th>Trades</th><th>Charges</th></tr></thead>
                    <tbody>
                      {btCompare.map((c) => (
                        <tr key={c.strategy_name}>
                          <td><strong>{c.strategy_name}</strong></td>
                          <td className={c.total_return_pct >= 0 ? 'pos' : 'neg'}>{c.total_return_pct}%</td>
                          <td>{fmtInr(c.net_profit_inr)}</td>
                          <td>-{c.max_drawdown_pct}%</td>
                          <td>{c.win_rate_pct}%</td>
                          <td>{c.sharpe_ratio ?? '—'}</td>
                          <td>{c.num_trades}</td>
                          <td>{fmtInr(c.total_charges_inr)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 7. NOTIFICATIONS */}
          {tab === 'notifications' && (
            <div className="grid" style={{ gap: 16 }}>
              <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 18 }}>Monitoring &amp; Trading Alerts</h2>
                  <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>Tracks stop-loss alerts, target hits, news events, and IST market summaries.</p>
                </div>
                <button className="btn btn-primary" onClick={handleRunMonitor}>Run Monitor Cycle Now</button>
              </div>
              <div className="grid" style={{ gap: 10 }}>
                {notifications.length === 0 ? (
                  <div className="card muted">No alerts yet. Click "Run Monitor Cycle Now" to generate a watchlist &amp; portfolio check.</div>
                ) : notifications.map((n) => (
                  <div key={n.id} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
                        <span className={`badge ${n.severity === 'CRITICAL' ? 'badge-red' : n.severity === 'WARNING' ? 'badge-amber' : 'badge-blue'}`}>{n.category}</span>
                        <strong>{n.title}</strong>
                      </div>
                      <div className="muted" style={{ fontSize: 13 }}>{n.message}</div>
                      <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>{n.created_at}</div>
                    </div>
                    {!n.is_read && <button className="btn" onClick={async () => { await api.markRead(n.id); await loadCore() }}>Mark Read</button>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 8. SETTINGS & BROKERS */}
          {tab === 'settings' && appSettings && (
            <div className="grid" style={{ gap: 16 }}>
              <div className="grid grid-2">
                <div className="card">
                  <h3 style={{ marginTop: 0 }}>Safety &amp; Kill Switch</h3>
                  <p className="muted" style={{ fontSize: 13 }}>
                    Trading Mode: <strong>{appSettings.trading_mode.toUpperCase()}</strong> · Live Broker Execution:{' '}
                    <strong>{appSettings.live_trading_enabled ? 'ENABLED' : 'LOCKED / DISABLED'}</strong>
                  </p>
                  <button
                    className={`btn ${appSettings.global_kill_switch ? 'btn-green' : 'btn-red'}`}
                    onClick={() => handleKillSwitch(!appSettings.global_kill_switch)}
                  >
                    <ShieldAlert size={15} />
                    {appSettings.global_kill_switch ? 'Deactivate Global Kill Switch' : 'Activate Global Kill Switch (Block All Buys)'}
                  </button>
                </div>

                <div className="card">
                  <h3 style={{ marginTop: 0 }}>Risk Limits (Non-Overridable by AI)</h3>
                  <div style={{ fontSize: 13, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <span>Max Risk / Trade: <strong>{appSettings.risk_limits.max_risk_per_trade_pct}%</strong></span>
                    <span>Max Position Size: <strong>{appSettings.risk_limits.max_position_pct}%</strong></span>
                    <span>Max Portfolio Exposure: <strong>{appSettings.risk_limits.max_portfolio_exposure_pct}%</strong></span>
                    <span>Max Holdings: <strong>{appSettings.risk_limits.max_simultaneous_holdings}</strong></span>
                    <span>Min Risk/Reward: <strong>1:{appSettings.risk_limits.min_risk_reward_ratio}</strong></span>
                    <span>Min Share Price: <strong>₹{appSettings.risk_limits.min_share_price_inr}</strong></span>
                  </div>
                </div>
              </div>

              <div className="card">
                <h3 style={{ marginTop: 0 }}>Indian Broker Adapters (Future Live Module)</h3>
                <div className="grid grid-2">
                  {appSettings.brokers.map((b) => (
                    <div key={b.broker} style={{ background: 'var(--bg)', padding: 12, borderRadius: 10, border: '1px solid var(--border)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <strong>{b.broker}</strong>
                        <span className={`badge ${b.configured ? 'badge-blue' : 'badge-amber'}`}>{b.configured ? 'Configured' : 'Not Configured'}</span>
                      </div>
                      <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>{b.status_message}</div>
                    </div>
                  ))}
                </div>
                <div style={{ marginTop: 14 }}>
                  <button
                    className="btn"
                    onClick={async () => {
                      const prev = await api.previewBrokerOrder({ broker: 'zerodha', symbol: 'ITC.NS', side: 'BUY', quantity: 1, estimated_price: 302 })
                      setBrokerPreview(prev)
                    }}
                  >
                    Test Future Live Order Approval Preview (Zerodha CNC)
                  </button>
                  {brokerPreview && (
                    <div className="explain-box" style={{ marginTop: 10 }}>
                      <strong>Preview #{brokerPreview.preview_id} ({brokerPreview.broker} · {brokerPreview.product}):</strong>{' '}
                      {brokerPreview.side} {brokerPreview.quantity} {brokerPreview.symbol} @ {fmtInr(brokerPreview.estimated_price)} —{' '}
                      {brokerPreview.block_reason}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 9. BEGINNER GLOSSARY */}
          {tab === 'glossary' && (
            <div className="grid grid-3">
              {glossary.map((g) => (
                <div key={g.term} className="card">
                  <h3 style={{ margin: '0 0 8px', color: '#93c5fd' }}>{g.term}</h3>
                  <p style={{ fontSize: 13.5, margin: '0 0 8px' }}>{g.simple_english}</p>
                  <div className="hinglish-box" style={{ marginBottom: 8, fontSize: 12.5 }}>
                    <strong>Easy Hinglish:</strong> {g.hinglish_tip}
                  </div>
                  <div className="muted" style={{ fontSize: 12 }}><strong>Example:</strong> {g.example_inr}</div>
                </div>
              ))}
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
