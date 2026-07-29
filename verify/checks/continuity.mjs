// C3 — every calendar day within the record's own range must be present.
// A missing interior day is the classic way to hide a bad one; this check
// only looks at HEAD's curve (history of the curve's *shape* is C2's job).
import { calendarGapDays } from '../../src/canon.js';

/** @param {'daily'|'weekdays'|'weekly'} cadence */
export function checkContinuity(record, cadence = 'daily') {
  const findings = [];
  if (!record || !Array.isArray(record.equity_curve) || record.equity_curve.length < 2) return findings;

  const dates = record.equity_curve.map((c) => c.date);
  const expectedGap = cadence === 'weekly' ? 7 : 1;

  for (let i = 1; i < dates.length; i++) {
    const gap = calendarGapDays(dates[i - 1], dates[i]);
    if (cadence === 'weekdays') {
      // a gap of 3 spanning a weekend is normal; anything else interior is a miss
      const dow = new Date(dates[i - 1] + 'T00:00:00Z').getUTCDay(); // 5 = Friday
      const expected = dow === 5 ? 3 : 1;
      if (gap !== expected) {
        findings.push(mkFinding(dates[i - 1], dates[i], gap - expected));
      }
    } else if (gap !== expectedGap) {
      findings.push(mkFinding(dates[i - 1], dates[i], gap - expectedGap));
    }
  }
  return findings;
}

function mkFinding(fromDate, toDate, missingDays) {
  const severity = missingDays > 0 ? 'error' : 'note'; // negative = duplicate/out-of-order, caught elsewhere too
  return {
    id: `C3-${fromDate}-${toDate}`,
    check: 'C3',
    severity,
    message: missingDays > 0
      ? `CONTINUITY-GAP: ${missingDays} calendar day(s) missing between ${fromDate} and ${toDate}.`
      : `CONTINUITY-OVERLAP: ${fromDate} and ${toDate} are ${Math.abs(missingDays)} day(s) closer than the expected cadence.`,
    evidence: [],
  };
}
