// C9 — validates the amendments ledger itself, and produces the set of
// "declared" commit SHAs that checkAppend (C2) cross-references. The rule
// that gives §7 teeth: an append violation with no matching entry here is
// an integrity failure; one that has an entry is a disclosed amendment.
import { validateAmendments } from '../../src/schema.js';
import { calendarGapDays } from '../../src/canon.js';

/**
 * @param {object|null} ledger the parsed amendments.json, or null if absent
 * @param {Array<{sha, committerDate}>} history the record's own commit history (for disclosure-latency)
 * @returns {{declaredTransitions: Set<string>, findings: Array}}
 */
export function checkAmendments(ledger, history = []) {
  const findings = [];
  const declaredTransitions = new Set();

  if (ledger == null) {
    return { declaredTransitions, findings }; // absence isn't itself a finding — plenty of records have never needed one
  }

  const { valid, errors } = validateAmendments(ledger);
  if (!valid) {
    for (const e of errors) {
      findings.push({ id: `C9-schema-${e.path}`, check: 'C9', severity: 'error', message: `amendments.json ${e.path || '(root)'}: ${e.message}`, evidence: [] });
    }
    return { declaredTransitions, findings };
  }

  const byCommit = new Map(history.map((h) => [h.sha, h]));
  const bySha = new Map(); // full sha -> matched short sha lookups too
  for (const h of history) bySha.set(h.sha.slice(0, 7), h.sha);

  for (const a of ledger.amendments) {
    // the amendment may reference a short or full sha
    const fullSha = byCommit.has(a.commit) ? a.commit : bySha.get(a.commit);
    if (!fullSha) {
      findings.push({
        id: `C9-unmatched-${a.commit}`,
        check: 'C9',
        severity: 'note',
        message: `AMENDMENT-UNMATCHED: amendments.json references commit ${a.commit}, which was not found in the record's history (wrong repo, or not yet pushed).`,
        evidence: [],
      });
      continue;
    }
    declaredTransitions.add(fullSha);

    const commitEntry = byCommit.get(fullSha);
    if (commitEntry?.committerDate) {
      const commitDay = commitEntry.committerDate.slice(0, 10);
      const latencyDays = calendarGapDays(commitDay, a.date);
      if (latencyDays > 0) {
        findings.push({
          id: `C9-latency-${a.commit}`,
          check: 'C9',
          severity: 'note',
          message: `AMENDMENT-LATENCY: the change in ${fullSha.slice(0, 7)} (${commitDay}) was disclosed ${latencyDays} day(s) later, in the amendment dated ${a.date}. Disclosed is far better than undisclosed — but it was not simultaneous.`,
          evidence: [],
        });
      }
    }
  }

  return { declaredTransitions, findings };
}
