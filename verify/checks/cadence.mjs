// C4 — gaps in PUBLICATION, as distinct from gaps in the record's own
// calendar (that's C3). A publisher can go quiet for two weeks and then
// catch up in one commit — c3 would see a continuous curve, but the public
// history shows a silent stretch. Report it either way; catching up is much
// better than the alternative (silently never publishing the gap at all).
export function checkCadence(history, { maxAgeHours = 30, now = new Date() } = {}) {
  const findings = [];
  if (!history.length) return findings;

  // publication days, from committer dates (self-asserted — see THREAT-MODEL.md;
  // this check is about cadence PATTERN, not proving WHEN, so self-asserted dates
  // are an acceptable input here even though no positive timestamp claim rests on them)
  const pubDays = [...new Set(history.map((h) => h.committerDate.slice(0, 10)))].sort();
  let longestGapH = 0;
  for (let i = 1; i < pubDays.length; i++) {
    const gapH = (new Date(pubDays[i] + 'T00:00:00Z') - new Date(pubDays[i - 1] + 'T00:00:00Z')) / 3600000;
    if (gapH > longestGapH) longestGapH = gapH;
    if (gapH > 48) {
      // did the record's own day count catch up across the gap, or did days silently vanish?
      const before = lastRecordAtOrBefore(history, pubDays[i - 1]);
      const after = lastRecordAtOrBefore(history, pubDays[i]);
      const beforeDays = before?.record?.days_live ?? null;
      const afterDays = after?.record?.days_live ?? null;
      const expectedDays = beforeDays != null ? beforeDays + Math.round(gapH / 24) : null;
      const caughtUp = expectedDays != null && afterDays != null && afterDays >= expectedDays;
      findings.push({
        id: `C4-gap-${pubDays[i - 1]}-${pubDays[i]}`,
        check: 'C4',
        severity: caughtUp ? 'note' : 'warn',
        message: `CADENCE-GAP: no publication between ${pubDays[i - 1]} and ${pubDays[i]} (${Math.round(gapH)}h). ` +
          (afterDays == null ? 'Could not determine whether the missed days were caught up.'
            : caughtUp ? 'The missed days were published on catch-up.'
            : 'The record does not show the missed days having been caught up — see C3 for whether they are silently absent.'),
        evidence: [],
      });
    }
  }

  const last = history[history.length - 1];
  const lastPubMs = new Date(last.committerDate).getTime();
  const ageH = (now.getTime() - lastPubMs) / 3600000;
  if (ageH > maxAgeHours) {
    findings.push({
      id: 'C4-stale',
      check: 'C4',
      severity: 'warn',
      message: `CADENCE-STALE: HEAD was last published ${Math.round(ageH)}h ago (threshold ${maxAgeHours}h).`,
      evidence: [],
    });
  }

  return findings;
}

function lastRecordAtOrBefore(history, day) {
  let found = null;
  for (const h of history) {
    if (h.committerDate.slice(0, 10) <= day) found = h; else break;
  }
  return found;
}
