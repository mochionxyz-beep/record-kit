// C10 — identity and commit hygiene. Not about who the publisher IS (this
// toolkit takes no position on that) — about whether the record's own
// commits are consistent with whatever the publisher has declared, and
// about a commit timezone leaking a location.
const TZ_OFFSET_RE = /([+-])(\d{2}):?(\d{2})$/;

/**
 * @param {Array<{sha, authorEmail, committerDate}>} history
 * @param {string[]|null} allowedAuthors declared author emails; null = don't check
 */
export function checkIdentity(history, allowedAuthors = null) {
  const findings = [];
  const seen = new Set();

  for (const h of history) {
    if (h.authorEmail) seen.add(h.authorEmail);
    if (allowedAuthors && h.authorEmail && !allowedAuthors.includes(h.authorEmail)) {
      findings.push({
        id: `C10-author-${h.sha.slice(0, 7)}`,
        check: 'C10',
        severity: 'warn',
        message: `IDENTITY-UNEXPECTED-AUTHOR: ${h.sha.slice(0, 7)} (${h.date}) authored by "${h.authorEmail}", not in the declared identity list.`,
        evidence: [],
      });
    }
    const m = TZ_OFFSET_RE.exec(h.committerDate || '');
    if (m && !(m[1] === '+' && m[2] === '00' && m[3] === '00')) {
      findings.push({
        id: `C10-tz-${h.sha.slice(0, 7)}`,
        check: 'C10',
        severity: 'note',
        message: `IDENTITY-NON-UTC: ${h.sha.slice(0, 7)} (${h.date}) committed with timezone offset ${m[1]}${m[2]}:${m[3]}, not UTC. A local timezone across many commits can narrow down a publisher's location.`,
        evidence: [],
      });
    }
  }

  return { findings, authorsObserved: [...seen] };
}
