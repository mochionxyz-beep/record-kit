// Shared primitives: numeric tolerance, date arithmetic, curve keying.
// SPEC.md §5 "Numeric tolerance" is implemented here, once.

/** Count decimal places actually used across a set of numbers. */
export function inferDecimals(numbers) {
  let max = 0;
  for (const n of numbers) {
    if (n == null || !isFinite(n)) continue;
    const s = String(n);
    const i = s.indexOf('.');
    if (i >= 0) max = Math.max(max, s.length - i - 1);
  }
  return max;
}

/** tau = max(10^-d, 1e-9), per SPEC.md §5. */
export function tolerance(decimals) {
  return Math.max(Math.pow(10, -decimals), 1e-9);
}

export function within(a, b, tau) {
  if (a == null || b == null) return a === b;
  return Math.abs(a - b) <= tau;
}

/** Key a curve's candles by date -> candle, for set/diff operations. */
export function byDate(curve) {
  const m = new Map();
  for (const p of curve || []) m.set(p.date, p);
  return m;
}

export function sortedDates(curve) {
  return (curve || []).map((p) => p.date).slice().sort();
}

/** Strict date-string comparison (ISO 8601 'YYYY-MM-DD' sorts lexically). */
export function dateLess(a, b) {
  return a < b;
}

export function isSortedUnique(dates) {
  for (let i = 1; i < dates.length; i++) {
    if (!dateLess(dates[i - 1], dates[i])) return false;
  }
  return true;
}

/** Calendar-day gaps between consecutive ISO dates (assumes daily cadence). */
export function calendarGapDays(a, b) {
  const da = new Date(a + 'T00:00:00Z').getTime();
  const db = new Date(b + 'T00:00:00Z').getTime();
  return Math.round((db - da) / 86400000);
}
