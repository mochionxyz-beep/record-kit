// Full report.v1 JSON, and the trimmed verify-json meant to be committed
// alongside the record for a component to read (see spec/report.v1.schema.json).
export function formatJson(report) {
  return JSON.stringify(report, null, 2);
}

export function formatVerifyJson(report) {
  const trimmed = {
    report_version: report.report_version,
    verifier: report.verifier,
    generated_at: report.generated_at,
    ...(report.scope?.since ? { scope: { since: report.scope.since } } : {}),
    verdict: report.verdict,
    claims: report.claims,
    stats: {
      days_published: report.stats.days_published,
      days_backfilled: report.stats.days_backfilled,
      days_witnessed: report.stats.days_witnessed,
    },
    finding_counts: countBySeverity(report.findings),
  };
  return JSON.stringify(trimmed, null, 2);
}

function countBySeverity(findings) {
  const c = { error: 0, warn: 0, note: 0, unknown: 0 };
  for (const f of findings) c[f.severity] = (c[f.severity] || 0) + 1;
  return c;
}
