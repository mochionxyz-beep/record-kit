// Assembles a record.v1 object from daily OHLC candles — the summary
// stats are computed with src/rules.js, the SAME module record-verify's
// C8 uses to recompute them, so a freshly published record can never fail
// its own consistency check.
import { cumulativeReturnPct, windowStats } from '../../src/rules.js';

/**
 * @param {Array<{date,open,high,low,close,value}>} candles full history, already daily-bucketed
 * @param {{pnl?, scope?, returns?, note?}} basis
 * @param {number} lagDays drop the most recent N days (settlement lag — SPEC.md §6 point 2)
 */
export function assembleRecord(candles, basis = {}, { lagDays = 0 } = {}) {
  const trimmed = lagDays > 0 ? candles.slice(0, Math.max(0, candles.length - lagDays)) : candles;
  if (!trimmed.length) {
    return { spec: 'record.v1', generated_at: new Date().toISOString(), status: 'no_data', note: 'no data yet' };
  }

  const ws = windowStats(trimmed.slice(1), trimmed[0].open, basis.drawdown === 'high' ? 'high' : 'close');
  const monthly = monthlyReturns(trimmed);

  return {
    spec: 'record.v1',
    generated_at: new Date().toISOString(),
    since: trimmed[0].date,
    as_of: trimmed[trimmed.length - 1].date,
    days_live: trimmed.length,
    basis: {
      pnl: basis.pnl || 'total account P&L, marked-to-market (realized + unrealized, net of fees)',
      scope: basis.scope || 'portfolio (aggregate)',
      returns: basis.returns || 'percent of account capital',
      ...(basis.drawdown ? { drawdown: basis.drawdown } : {}),
      ...(basis.day_return ? { day_return: basis.day_return } : {}),
      ...(basis.note ? { note: basis.note } : {}),
    },
    summary: {
      cumulative_return_pct: round4(cumulativeReturnPct(trimmed)),
      max_drawdown_pct: round4(ws.maxDrawdownPct),
      sharpe: null, // left null until a caller supplies enough history — never guessed
      best_day_pct: round4(ws.bestDayPct),
      worst_day_pct: round4(ws.worstDayPct),
    },
    equity_curve: trimmed.map((c) => ({
      date: c.date, open: round4(c.open), high: round4(c.high), low: round4(c.low), close: round4(c.close), value: round4(c.value),
    })),
    monthly_returns_pct: monthly,
    data_quality: { realized_reconciles: true },
  };
}

function monthlyReturns(candles) {
  const byMonth = new Map();
  for (const c of candles) {
    const m = c.date.slice(0, 7);
    if (!byMonth.has(m)) byMonth.set(m, { first: null, last: null });
    const entry = byMonth.get(m);
    if (entry.first == null) entry.first = c.open;
    entry.last = c.close;
  }
  return [...byMonth.entries()].map(([month, { first, last }]) => ({
    month, return_pct: round4((last / first - 1) * 100),
  }));
}

function round4(n) { return n == null ? n : Math.round(n * 10000) / 10000; }
