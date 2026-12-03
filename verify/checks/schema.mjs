// C1 — every revision from adoption on. "Adoption" = the first revision that
// declares spec "record.v1" (docs/migrating.md: conformance is forward-only).
// Revisions before it are pre-adoption history: summarized in ONE note, never
// silently dropped. HEAD must always declare record.v1 — a record that never
// adopts can't pass C1 by having nothing to check.
import { validateRecord } from '../../src/schema.js';

export function checkSchema(history, { since } = {}) {
  const findings = [];
  const parsed = history.filter((h) => h.record !== undefined && h.record !== null);
  const adoptIdx = parsed.findIndex((h) => h.record.spec === 'record.v1');
  const pre = adoptIdx === -1 ? parsed.slice(0, -1) : parsed.slice(0, adoptIdx);
  const judged = adoptIdx === -1 ? parsed.slice(-1) : parsed.slice(adoptIdx);
  const scoped = since ? judged.filter((h) => h.date >= since) : judged;
  const outOfScope = judged.length - scoped.length;
  if (pre.length) {
    findings.push({ id: 'C1-pre-adoption', check: 'C1', severity: 'note',
      message: `PRE-ADOPTION: ${pre.length} revision(s) (${pre[0].date} → ${pre[pre.length - 1].date}) predate record.v1 and are not schema-checked.`, evidence: [] });
  }
  if (outOfScope) {
    findings.push({ id: 'C1-out-of-scope', check: 'C1', severity: 'note',
      message: `OUT-OF-SCOPE: ${outOfScope} revision(s) before --since ${since} not schema-checked.`, evidence: [] });
  }
  for (const h of scoped) {
    const { valid, errors } = validateRecord(h.record);
    if (!valid) for (const e of errors) findings.push({
      id: `C1-${h.sha.slice(0, 7)}-${e.path}`, check: 'C1', severity: 'error',
      message: `${h.sha.slice(0, 7)} (${h.date}): ${e.path || '(root)'} — ${e.message}`, evidence: [] });
  }
  return findings;
}
