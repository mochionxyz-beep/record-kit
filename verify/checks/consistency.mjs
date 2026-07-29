// C8 — does the published summary actually match the published curve?
// Catches a doctored summary over an honest curve, an honest summary that
// silently drifted from a later-edited curve, and the specific real-world
// bug that motivated this check: best/worst day published as an index-point
// delta under the percent-return field name (see SPEC.md §5).
import { windowStats, cumulativeReturnPct, dayDeltas } from '../../src/rules.js';
import { tolerance, inferDecimals, within } from '../../src/canon.js';

export function checkConsistency(record) {
  const findings = [];
  if (!record || !Array.isArray(record.equity_curve) || !record.summary) return findings;

  const curve = record.equity_curve;
  const drawdownBasis = record.basis?.drawdown === 'high' ? 'high' : 'close';
  const dayReturnBasis = record.basis?.day_return === 'index_points' ? 'index_points' : 'percent';

  const recomputedReturn = cumulativeReturnPct(curve);
  cmp(findings, 'cumulative_return_pct', record.summary.cumulative_return_pct, recomputedReturn);

  const ws = windowStats(curve.slice(1), curve[0].open, drawdownBasis);
  cmp(findings, 'max_drawdown_pct', record.summary.max_drawdown_pct, ws.maxDrawdownPct);

  // best/worst day: compare against BOTH the percent-return and index-point-delta
  // definitions, to name the specific finding when a publisher has the two
  // confused rather than just reporting "doesn't match anything."
  const deltas = dayDeltas(curve.slice(1), curve[0].open);
  const bestIdx = Math.max(...deltas);
  const worstIdx = Math.min(...deltas);

  checkDayStat(findings, 'best_day_pct', record.summary.best_day_pct, ws.bestDayPct, bestIdx, dayReturnBasis);
  checkDayStat(findings, 'worst_day_pct', record.summary.worst_day_pct, ws.worstDayPct, worstIdx, dayReturnBasis);

  return findings;
}

// Tolerance is inferred from the PUBLISHED field's own decimal precision, not the
// curve's — a summary field is very often published rounded to 2dp even when the
// curve underneath carries 4dp, and "rounds to the same 2dp value" must not be
// reported as an inconsistency. Half the last decimal place is the rounding band.
function fieldTau(published) {
  return Math.max(tolerance(inferDecimals([published])) / 2, 1e-4);
}

function cmp(findings, field, published, recomputed) {
  if (published == null || recomputed == null) return;
  if (!within(published, recomputed, fieldTau(published))) {
    findings.push({
      id: `C8-${field}`,
      check: 'C8',
      severity: 'warn',
      message: `CONSISTENCY: summary.${field} is ${published} but recomputing from equity_curve gives ${round(recomputed)}.`,
      evidence: [],
    });
  }
}

function checkDayStat(findings, field, published, recomputedPercent, recomputedIndexPoints, declaredBasis) {
  if (published == null) return;
  const tau = fieldTau(published);
  const matchesPercent = within(published, recomputedPercent, tau);
  const matchesIndexPoints = within(published, recomputedIndexPoints, tau);

  if (declaredBasis === 'percent' && !matchesPercent && matchesIndexPoints) {
    findings.push({
      id: `C8-daydef-${field}`,
      check: 'C8',
      severity: 'warn',
      message: `CONSISTENCY-DAYDEF: summary.${field}=${published} matches the index-point delta (${round(recomputedIndexPoints)}), ` +
        `not the percent return (${round(recomputedPercent)}) that basis.day_return="percent" (the default) declares. ` +
        `Either fix the computation or set basis.day_return to "index_points" to declare the convention actually in use.`,
      evidence: [],
    });
  } else if (declaredBasis === 'percent' && !matchesPercent && !matchesIndexPoints) {
    findings.push({
      id: `C8-${field}`,
      check: 'C8',
      severity: 'warn',
      message: `CONSISTENCY: summary.${field} is ${published} but recomputing (percent return) from equity_curve gives ${round(recomputedPercent)}.`,
      evidence: [],
    });
  } else if (declaredBasis === 'index_points' && !matchesIndexPoints) {
    findings.push({
      id: `C8-${field}`,
      check: 'C8',
      severity: 'warn',
      message: `CONSISTENCY: summary.${field} is ${published} but recomputing (index-point delta, as declared by basis.day_return) gives ${round(recomputedIndexPoints)}.`,
      evidence: [],
    });
  }
}

function round(n) { return Math.round(n * 10000) / 10000; }
