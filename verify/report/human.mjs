// The human-readable report. Every report this formatter produces ends with
// the same disclaimer, verbatim — see CLAIMS.md. This is not decoration.
const VERDICT_TEXT = {
  PASS: 'PASS — no evidence of alteration',
  PASS_WITH_FINDINGS: 'PASS WITH FINDINGS — no evidence of a rewritten return',
  FAIL: 'FAIL — the record was altered after publication',
  INCONCLUSIVE: 'INCONCLUSIVE — evidence unavailable',
};

export function formatHuman(report) {
  const lines = [];
  lines.push(`record-verify ${report.verifier.version} — ${report.subject.target}`);
  lines.push(`subject: ${report.subject.record}${report.subject.url ? '  ·  ' + report.subject.url : ''}`);
  if (report.scope?.since) lines.push(`scope:   judged from ${report.scope.since} on (--since); earlier history is counted in notes, not judged`);
  lines.push('');
  lines.push(`VERDICT: ${VERDICT_TEXT[report.verdict] || report.verdict}`);
  lines.push('');
  lines.push(`  append-only        ${claimLine(report.claims.append_only)}`);
  lines.push(`  unbroken           ${claimLine(report.claims.unbroken)}`);
  lines.push(`  witnessed          ${claimLine(report.claims.witnessed)}`);
  lines.push(`  bounded            ${claimLine(report.claims.bounded)}`);
  lines.push('');
  lines.push(`  ${report.stats.days_published} days published  ·  ${report.stats.days_backfilled} backfilled at launch  ·  ${report.stats.days_witnessed} witnessed live` +
    (report.stats.days_published ? ` (${((report.stats.days_witnessed / report.stats.days_published) * 100).toFixed(0)}%)` : ''));
  lines.push('');

  if (report.findings.length) {
    lines.push('FINDINGS');
    for (const f of sortBySeverity(report.findings)) {
      lines.push(`  ${pad(f.severity)}  ${f.message}`);
    }
    lines.push('');
  }

  lines.push('EVIDENCE');
  lines.push(`  ${pad('source', 24)}${pad('strength', 22)}coverage`);
  for (const e of report.evidence) {
    lines.push(`  ${pad(e.source, 24)}${pad(e.strength, 22)}${e.coverage}`);
  }
  lines.push('');
  lines.push('This is a self-reported record. These checks show it has not been altered');
  lines.push('since publication. They do NOT show that the numbers are real. See CLAIMS.md.');

  return lines.join('\n');
}

function claimLine(v) {
  return v === 'pass' ? 'pass' : v === 'fail' ? 'FAIL' : 'unknown (evidence unavailable)';
}

function sortBySeverity(findings) {
  const order = { error: 0, warn: 1, note: 2, unknown: 3 };
  return findings.slice().sort((a, b) => order[a.severity] - order[b.severity]);
}

function pad(s, n = 6) {
  return String(s).padEnd(n);
}
