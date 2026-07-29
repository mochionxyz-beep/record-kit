// C6b — the honest "how much of this was witnessed as it happened" split.
// The genesis commit (the first one to contain a non-empty curve) usually
// carries some days that predate it — normal for a launch. This check
// names exactly how many, always, whether or not it flatters the publisher.
export function checkIncubation(history) {
  const withCurve = history.filter((h) => h.record && Array.isArray(h.record.equity_curve) && h.record.equity_curve.length > 0);
  if (!withCurve.length) {
    return { daysPublished: 0, daysBackfilled: 0, daysWitnessed: 0, witnessedPct: null, findings: [] };
  }

  const genesis = withCurve[0];
  const genesisDay = (genesis.committerDate || genesis.date || '').slice(0, 10);
  const daysBackfilled = genesis.record.equity_curve.filter((c) => c.date < genesisDay).length;

  const head = withCurve[withCurve.length - 1];
  const daysPublished = head.record.days_live ?? head.record.equity_curve.length;
  const daysWitnessed = Math.max(0, daysPublished - daysBackfilled);
  const witnessedPct = daysPublished ? (daysWitnessed / daysPublished) * 100 : null;

  const findings = [{
    id: 'C6b-incubation',
    check: 'C6b',
    severity: witnessedPct != null && witnessedPct < 50 ? 'warn' : 'note',
    message: `INCUBATION: ${daysPublished} days published, ${daysBackfilled} backfilled at genesis (${genesis.sha.slice(0, 7)}, ${genesisDay}), ${daysWitnessed} witnessed live (${witnessedPct == null ? 'n/a' : witnessedPct.toFixed(1) + '%'}).`,
    evidence: [],
  }];

  return { daysPublished, daysBackfilled, daysWitnessed, witnessedPct, findings };
}
