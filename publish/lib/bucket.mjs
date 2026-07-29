// Buckets a (possibly sub-daily) TWR-chained index series into daily OHLC
// candles. `open` is anchored to the PRIOR day's close (not the first
// intraday sample) so the curve has no artificial gaps between days.
import { cumulativeReturnPct } from '../../src/rules.js';

/**
 * @param {Array<{timestamp: Date, index: number}>} series ascending, chained (see twr.mjs)
 * @returns {Array<{date, open, high, low, close, value}>}
 */
export function bucketDaily(series) {
  if (!series.length) return [];
  const byDay = new Map();
  for (const p of series) {
    const day = p.timestamp.toISOString().slice(0, 10);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(p.index);
  }
  const days = [...byDay.keys()].sort();
  const candles = [];
  let prevClose = series[0].index; // the base — the first sample IS day one's open
  for (const day of days) {
    const values = byDay.get(day);
    const open = prevClose;
    const close = values[values.length - 1];
    const high = Math.max(open, close, ...values);
    const low = Math.min(open, close, ...values);
    candles.push({ date: day, open, high, low, close, value: close });
    prevClose = close;
  }
  return candles;
}

export { cumulativeReturnPct };
