// The single source of truth for the day-outcome rule and window-local stats.
// Both record-verify (Node) and <verified-tape> (browser) import this file
// directly — it replaces three hand-kept copies of the same constant that
// previously had to be edited in lockstep. See spec/vectors/outcome.json and
// spec/vectors/stats.json for the conformance vectors this file must satisfy.

export const FLAT_EPS = 0.05; // index points, per spec/params.json

/** @param {number} delta close - previous close, in index points */
export function outcome(delta) {
  if (delta > FLAT_EPS) return 'green';
  if (delta < -FLAT_EPS) return 'red';
  return 'flat';
}

function closeOf(point) {
  return point.close != null ? point.close : point.value;
}

/** Day-over-day deltas for a curve, seeded by prevClose (SPEC.md §5.1). */
export function dayDeltas(curve, prevClose = 100) {
  return curve.map((p, i) => {
    const prev = i ? closeOf(curve[i - 1]) : prevClose;
    return closeOf(p) - prev;
  });
}

/** Green/red/flat counts over a curve. */
export function tally(curve, prevClose = 100) {
  const t = { green: 0, red: 0, flat: 0 };
  for (const d of dayDeltas(curve, prevClose)) t[outcome(d)]++;
  return t;
}

/** Percent return between two closes (SPEC.md §5 — NOT an index-point delta). */
export function percentReturn(closeT, closePrev) {
  return (closeT / closePrev - 1) * 100;
}

/**
 * Window-local stats: return, drawdown (per `drawdownBasis`), best/worst day
 * (as a true percent return, per SPEC.md §5), green/red/flat counts.
 * @param {Array} curve
 * @param {number} prevClose
 * @param {'close'|'high'} drawdownBasis
 */
export function windowStats(curve, prevClose = 100, drawdownBasis = 'close') {
  const n = curve.length;
  if (!n) return { ret: null, maxDrawdownPct: null, bestDayPct: null, worstDayPct: null, green: 0, red: 0, flat: 0, days: 0 };

  const lastClose = closeOf(curve[n - 1]);
  const ret = prevClose ? percentReturn(lastClose, prevClose) : null;

  let peakClose = prevClose;
  let peakHigh = prevClose;
  let maxDrawdownPct = 0;
  let bestDayPct = null;
  let worstDayPct = null;
  let green = 0, red = 0, flat = 0;
  let prevCloseRunning = prevClose;

  for (const p of curve) {
    const close = closeOf(p);
    const high = p.high != null ? p.high : close;

    if (close > peakClose) peakClose = close;
    if (high > peakHigh) peakHigh = high;

    const peak = drawdownBasis === 'high' ? peakHigh : peakClose;
    const dd = peak ? ((close - peak) / peak) * 100 : 0;
    if (dd < maxDrawdownPct) maxDrawdownPct = dd;

    const dayPct = prevCloseRunning ? percentReturn(close, prevCloseRunning) : 0;
    if (bestDayPct == null || dayPct > bestDayPct) bestDayPct = dayPct;
    if (worstDayPct == null || dayPct < worstDayPct) worstDayPct = dayPct;

    const delta = close - prevCloseRunning;
    const o = outcome(delta);
    if (o === 'green') green++; else if (o === 'red') red++; else flat++;

    prevCloseRunning = close;
  }

  return { ret, maxDrawdownPct, bestDayPct, worstDayPct, green, red, flat, days: n };
}

/** Cumulative return from index_base to the last close (SPEC.md §5). */
export function cumulativeReturnPct(curve, indexBase = 100) {
  if (!curve.length) return null;
  return percentReturn(closeOf(curve[curve.length - 1]), indexBase);
}
