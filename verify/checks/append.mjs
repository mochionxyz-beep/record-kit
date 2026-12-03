// C2 — the headline check. For each consecutive pair of record revisions,
// classify the transition. A day that was already published must still be
// there; if it isn't, or its value moved, this check names exactly what
// kind of change happened before deciding how alarmed to be about it.
// See spec/vectors/append.json and SPEC.md §7 for the rules this encodes.
import { byDate, sortedDates, tolerance, inferDecimals, within } from '../../src/canon.js';

const FIELDS = ['open', 'high', 'low', 'close', 'value'];

function closeOf(c) {
  return c.close != null ? c.close : c.value;
}

function allDecimals(curveA, curveB) {
  const nums = [];
  for (const m of [curveA, curveB]) for (const c of m.values()) for (const f of FIELDS) if (c[f] != null) nums.push(c[f]);
  return inferDecimals(nums);
}

/**
 * @param {Array} curveA older revision's equity_curve
 * @param {Array} curveB newer revision's equity_curve
 * @returns classification details for this single transition
 */
export function classifyTransition(curveA, curveB) {
  const A = byDate(curveA);
  const B = byDate(curveB);
  const datesA = sortedDates(curveA);
  const datesB = sortedDates(curveB);
  const setA = new Set(datesA);
  const setB = new Set(datesB);

  const newDates = datesB.filter((d) => !setA.has(d));
  const removedDates = datesA.filter((d) => !setB.has(d));
  const commonDates = datesA.filter((d) => setB.has(d));

  const tau = Math.max(tolerance(allDecimals(A, B)), 1e-6);

  const maxOldDate = datesA.length ? datesA[datesA.length - 1] : null;
  const extension = newDates.every((d) => maxOldDate == null || d > maxOldDate);

  let immutable = true;
  const changedDates = [];
  for (const d of commonDates) {
    const a = A.get(d), b = B.get(d);
    let same = true;
    for (const f of FIELDS) {
      if (a[f] != null && b[f] != null && !within(a[f], b[f], tau)) same = false;
    }
    if (!same) { immutable = false; changedDates.push(d); }
  }

  // Trim position: where do the removed dates sit relative to what remains?
  let trimPosition = null;
  if (removedDates.length) {
    const remaining = [...commonDates, ...newDates].sort();
    const minRemaining = remaining[0];
    const maxRemaining = remaining[remaining.length - 1];
    if (removedDates.every((d) => d < minRemaining)) trimPosition = 'head';
    else if (removedDates.every((d) => d > maxRemaining)) trimPosition = 'tail';
    else trimPosition = 'middle';
  }

  // Rebase: a constant additive shift on `close`, applied to every common day.
  let rebase = { detected: false, shift: null };
  if (commonDates.length && !immutable) {
    const shifts = commonDates.map((d) => closeOf(B.get(d)) - closeOf(A.get(d)));
    const first = shifts[0];
    const allSame = shifts.every((s) => within(s, first, tau * 2));
    if (allSame && Math.abs(first) > tau) rebase = { detected: true, shift: avg(shifts) };
  }

  // Rescale: a constant multiplicative ratio on `close`.
  let rescale = { detected: false, ratio: null };
  if (commonDates.length && !immutable && !rebase.detected) {
    const ratios = commonDates.map((d) => closeOf(B.get(d)) / closeOf(A.get(d)));
    const first = ratios[0];
    const allSame = ratios.every((r) => within(r, first, 1e-4));
    if (allSame && Math.abs(first - 1) > 1e-6) rescale = { detected: true, ratio: avg(ratios) };
  }

  // Return-edit: a change that is neither a uniform rebase nor a uniform rescale —
  // i.e. at least one day's value moved in a way not explained by re-indexing.
  const returnEdit = !immutable && !rebase.detected && !rescale.detected
    ? { detected: true, changedDates }
    : { detected: false, changedDates: [] };

  const classifications = [];
  if (trimPosition === 'head' || trimPosition === 'tail') classifications.push('TRIM');
  if (trimPosition === 'middle') classifications.push('GAP-DELETED');
  if (rebase.detected) classifications.push('REBASE');
  if (rescale.detected) classifications.push('RESCALE');
  if (returnEdit.detected) classifications.push('RETURN-EDIT');
  if (!classifications.length) classifications.push('APPEND');

  return {
    extension, immutable, newDates, removedDates, commonDates, trimPosition,
    rebase, rescale, returnEdit, classifications,
    cardinality: newDates.length,
  };
}

/** Detects keys present in summaryA but absent from summaryB (SCHEMA-SHRINK). */
export function classifySchemaShrink(summaryA, summaryB) {
  const a = new Set(Object.keys(summaryA || {}));
  const b = new Set(Object.keys(summaryB || {}));
  const keysRemoved = [...a].filter((k) => !b.has(k));
  const keysAdded = [...b].filter((k) => !a.has(k));
  return { detected: keysRemoved.length > 0, keysRemoved, keysAdded };
}

/**
 * Runs the append check across a full revision history (oldest first).
 * @param {Array<{sha, date, record}>} history each entry's `record` is the parsed JSON at that revision (or null if unparseable/no_data)
 * @param {{declaredTransitions?: Set<string>}} ctx declaredTransitions keyed by `${shaB}` for amendment cross-reference (C9 wires this)
 */
export function checkAppend(history, ctx = {}) {
  const findings = [];
  const declared = ctx.declaredTransitions || new Set();
  const withCurves = history.filter((h) => h.record && Array.isArray(h.record.equity_curve));

  let skipped = 0;
  for (let i = 1; i < withCurves.length; i++) {
    const prev = withCurves[i - 1];
    const cur = withCurves[i];
    if (ctx.since && cur.date < ctx.since) { skipped++; continue; }
    const t = classifyTransition(prev.record.equity_curve, cur.record.equity_curve);
    const isDeclared = declared.has(cur.sha);

    if (t.classifications.length === 1 && t.classifications[0] === 'APPEND') {
      if (t.cardinality > 1) {
        findings.push(mkFinding('C2', 'note', `${prev.date}→${cur.date} (${cur.sha.slice(0, 7)}): caught up ${t.cardinality} days in one publish`));
      }
      continue; // clean append, nothing else to say
    }

    for (const cls of t.classifications) {
      if (cls === 'RETURN-EDIT') {
        // Unforgivable regardless of declaration — a return that was already public changed.
        findings.push(mkFinding('C2', 'error',
          `APPEND-RETURN-EDIT at ${cur.sha.slice(0, 7)} (${cur.date}): the published value for ${t.returnEdit.changedDates.join(', ')} changed after it was already public. This is not a re-indexing — the day's own return moved.`));
      } else if (cls === 'GAP-DELETED') {
        findings.push(mkFinding('C2', 'error',
          `APPEND-GAP-DELETED at ${cur.sha.slice(0, 7)} (${cur.date}): ${t.removedDates.join(', ')} vanished from the middle of the record. This is the classic way to hide a bad day.`));
      } else if (cls === 'TRIM') {
        const sev = isDeclared ? 'note' : 'warn';
        findings.push(mkFinding('C2', sev,
          `APPEND-TRIM at ${cur.sha.slice(0, 7)} (${cur.date}): ${t.removedDates.length} day(s) removed from the ${t.trimPosition} (${t.removedDates.join(', ')}).${isDeclared ? ' Disclosed in amendments.json.' : ' No matching amendments.json entry.'}`));
      } else if (cls === 'REBASE') {
        const sev = isDeclared ? 'note' : 'warn';
        findings.push(mkFinding('C2', sev,
          `APPEND-REBASE at ${cur.sha.slice(0, 7)} (${cur.date}): every overlapping day's level shifted by a constant ${t.rebase.shift.toFixed(4)}. Daily returns preserved.${isDeclared ? ' Disclosed in amendments.json.' : ' No matching amendments.json entry.'}`));
      } else if (cls === 'RESCALE') {
        const sev = isDeclared ? 'note' : 'warn';
        findings.push(mkFinding('C2', sev,
          `APPEND-RESCALE at ${cur.sha.slice(0, 7)} (${cur.date}): every overlapping day's level scaled by a constant ratio ${t.rescale.ratio.toFixed(6)}.${isDeclared ? ' Disclosed in amendments.json.' : ' No matching amendments.json entry.'}`));
      }
    }

    const shrink = classifySchemaShrink(prev.record.summary, cur.record.summary);
    if (shrink.detected) {
      findings.push(mkFinding('C2', 'note',
        `SCHEMA-SHRINK at ${cur.sha.slice(0, 7)} (${cur.date}): summary keys removed: ${shrink.keysRemoved.join(', ')}.`));
    }
  }

  if (skipped) findings.push(mkFinding('C2', 'note', `OUT-OF-SCOPE: ${skipped} transition(s) before --since ${ctx.since} not classified.`));
  return findings;
}

function avg(xs) { return xs.reduce((a, b) => a + b, 0) / xs.length; }

function mkFinding(check, severity, message, evidence = []) {
  return { id: `${check}-${Math.random().toString(36).slice(2, 8)}`, check, severity, message, evidence };
}
