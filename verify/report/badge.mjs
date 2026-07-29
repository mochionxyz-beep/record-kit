// The frozen status string. See CLAIMS.md — "the third clause is not
// optional." This is the ONE place that string is assembled; nothing else
// in this toolkit should construct it by hand.
export function formatBadge(report) {
  const allPass = Object.values(report.claims).every((v) => v === 'pass');
  if (!allPass || report.verdict === 'FAIL' || report.verdict === 'INCONCLUSIVE') {
    return `${report.stats.days_published} days published · self-reported · not audited`;
  }
  return `${report.stats.days_published} days unbroken · never rewritten · self-reported`;
}
