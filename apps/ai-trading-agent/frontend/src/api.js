const BASE = '/api';

async function req(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || data.message || `HTTP ${res.status}`);
  }
  return data;
}

export const api = {
  health: () => req('/health'),
  marketOverview: () => req('/market/overview'),
  scanStocks: (topN = 10) => req(`/scanner?top_n=${topN}`),
  evaluateTradingModes: () => req('/trading-modes/evaluate'),
  scanIntraday: (topN = 8) => req(`/intraday/scan?top_n=${topN}`),
  evaluateOption: (underlying = 'NIFTY', direction = 'CALL', verified_quote = null) =>
    req(`/options/evaluate?underlying=${encodeURIComponent(underlying)}&direction=${direction}`, {
      method: 'POST',
      body: verified_quote ? JSON.stringify(verified_quote) : null,
    }),
  researchStock: (symbol) => req(`/research/${encodeURIComponent(symbol)}`),
  portfolio: () => req('/portfolio'),
  updateCapital: (total_capital_inr, reason = 'User wallet update') =>
    req('/portfolio/capital', { method: 'POST', body: JSON.stringify({ total_capital_inr, reason }) }),
  placePaperOrder: (payload) =>
    req('/paper/order', { method: 'POST', body: JSON.stringify(payload) }),
  exitMonitor: () => req('/paper/exit-monitor'),
  runBacktest: (payload) =>
    req('/backtest', { method: 'POST', body: JSON.stringify(payload) }),
  compareBacktests: (symbol, period = '2y', initial_capital_inr = 1000) =>
    req(`/backtest/compare?symbol=${encodeURIComponent(symbol)}&period=${period}&initial_capital_inr=${initial_capital_inr}`),
  backtestHistory: () => req('/backtest/history'),
  notifications: () => req('/notifications'),
  markRead: (id) => req(`/notifications/${id}/read`, { method: 'POST' }),
  runMonitor: () => req('/monitor/run', { method: 'POST' }),
  settings: () => req('/settings'),
  toggleKillSwitch: (active) =>
    req('/settings/kill-switch', { method: 'POST', body: JSON.stringify({ active }) }),
  previewBrokerOrder: (payload) =>
    req('/broker/preview', { method: 'POST', body: JSON.stringify(payload) }),
  glossary: () => req('/glossary'),
};
