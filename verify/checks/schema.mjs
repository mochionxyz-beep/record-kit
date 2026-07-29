// C1 — every revision, not just HEAD. A record that is well-formed today
// but wasn't always is still worth knowing about — an old malformed
// revision may be exactly where a leak or an inconsistency lives.
import { validateRecord } from '../../src/schema.js';

export function checkSchema(history) {
  const findings = [];
  for (const h of history) {
    if (h.record === undefined) continue; // couldn't parse — reported by the orchestrator, not here
    const { valid, errors } = validateRecord(h.record);
    if (!valid) {
      for (const e of errors) {
        findings.push({
          id: `C1-${h.sha.slice(0, 7)}-${e.path}`,
          check: 'C1',
          severity: 'error',
          message: `${h.sha.slice(0, 7)} (${h.date}): ${e.path || '(root)'} — ${e.message}`,
          evidence: [],
        });
      }
    }
  }
  return findings;
}
