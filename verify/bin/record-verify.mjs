#!/usr/bin/env node
// record-verify — audits a public record repo, adversarially. See CLAIMS.md
// before trusting anything this prints: a clean report shows the record
// hasn't been altered since publication. It does NOT show the numbers are real.
import { parseArgs } from 'node:util';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { fileHistory, showFile, ensureLocalRepo, parseOwnerRepo, headSha } from '../evidence/git.mjs';
import { fetchPushEvents } from '../evidence/github.mjs';
import { fetchCdxSnapshots } from '../evidence/wayback.mjs';
import { readWitnessCache, appendWitnessCache, defaultCacheDir } from '../evidence/cache.mjs';

import { checkSchema } from '../checks/schema.mjs';
import { checkAppend } from '../checks/append.mjs';
import { checkContinuity } from '../checks/continuity.mjs';
import { checkCadence } from '../checks/cadence.mjs';
import { checkAmendments } from '../checks/amendments.mjs';
import { checkIncubation } from '../checks/incubation.mjs';
import { checkConsistency } from '../checks/consistency.mjs';
import { checkSanitizeRecord } from '../checks/sanitize.mjs';
import { checkIdentity } from '../checks/identity.mjs';
import { checkPushChain, checkReachability } from '../checks/ancestry.mjs';
import { checkWitness, checkBackdating } from '../checks/witness.mjs';

import { formatHuman } from '../report/human.mjs';
import { formatJson, formatVerifyJson } from '../report/json.mjs';
import { formatBadge } from '../report/badge.mjs';

const pkg = JSON.parse(readFileSync(fileURLToPath(new URL('../../package.json', import.meta.url)), 'utf8'));

const USAGE = `record-verify <repo|path> [options]

Audits a public record repo, adversarially. Read CLAIMS.md before trusting
the output — a clean report shows the record hasn't been altered since
publication. It does NOT show the numbers are real.

Options:
  --record <path>          record file inside the repo   [default: data/public.json]
  --amendments <path>      [default: alongside the record]
  --url <url>              the record's public URL (enables archive corroboration)
  --since <date>           judge only revisions (C1) and transitions (C2) dated
                           on/after this date; earlier ones are counted in a
                           note, and the cutoff is printed in every report
  --cadence <daily|weekdays|weekly>                       [default: daily]
  --max-age <hours>        staleness threshold            [default: 30]
  --offline                skip network-dependent checks
  --require-evidence       exit INCONCLUSIVE if evidence-gathering failed
  --witness-cache <dir>    [default: ~/.record-verify/witness]
  --github-token <token>   or $GITHUB_TOKEN
  --denylist <path>        newline-separated terms C7 should treat as leaks
                           (venue names, strategy codenames, your own name).
                           KEEP THIS FILE OUT OF THE REPO — a committed list
                           of the terms you're hiding is an index of them.
  --identity <emails>      comma-separated author emails the record is
                           expected to be published by; anything else is
                           flagged. Omit to accept any author.
  --format human|json|verify-json|badge                   [default: human]
  --out <path>             write the report to a file instead of stdout
  --strict                 promote warnings to the FAIL verdict
  --help, -h               show this message

See docs/verify.md for a full walkthrough.`;

async function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(USAGE);
    return 0;
  }
  let values, positionals;
  try {
    ({ values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        record: { type: 'string' },
        amendments: { type: 'string' },
        url: { type: 'string' },
        since: { type: 'string' },
        cadence: { type: 'string', default: 'daily' },
        'max-age': { type: 'string', default: '30' },
        offline: { type: 'boolean', default: false },
        'require-evidence': { type: 'boolean', default: false },
        'witness-cache': { type: 'string' },
        'github-token': { type: 'string' },
        denylist: { type: 'string' },
        identity: { type: 'string' },
        format: { type: 'string', default: 'human' },
        out: { type: 'string' },
        strict: { type: 'boolean', default: false },
      },
    }));
  } catch (e) {
    console.error(`record-verify: ${e.message}\n\n${USAGE}`);
    return 2;
  }

  if (!positionals.length) {
    console.error(USAGE);
    return 2;
  }
  const target = positionals[0];
  if (values.since !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(values.since)) {
    console.error(`record-verify: --since must be a date (YYYY-MM-DD), got "${values.since}"`);
    return 2;
  }
  const recordPath = values.record || 'data/public.json';
  const cadence = values.cadence;
  const maxAgeHours = Number(values['max-age']);
  const offline = values.offline;
  const githubToken = values['github-token'] || process.env.GITHUB_TOKEN;
  const cacheDir = values['witness-cache'] || defaultCacheDir();

  // Publisher-specific leak terms for C7. Read from a file rather than argv so
  // the terms never land in shell history or a CI log — and the file itself
  // belongs OUTSIDE the repo (THREAT-MODEL.md: a committed denylist is a
  // perfect index of exactly what you're hiding).
  let denylist = [];
  if (values.denylist) {
    try {
      denylist = (await readFile(values.denylist, 'utf8'))
        .split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    } catch (e) {
      console.error(`record-verify: could not read --denylist "${values.denylist}": ${e.message}`);
      return 2;
    }
  }
  const allowedAuthors = values.identity
    ? values.identity.split(',').map((s) => s.trim()).filter(Boolean)
    : null;

  let workDir = null;
  let repoPath;
  try {
    if (isLocalPath(target)) {
      repoPath = target;
    } else {
      workDir = await mkdtemp(join(tmpdir(), 'record-verify-'));
      repoPath = await ensureLocalRepo(target, workDir);
    }
  } catch (e) {
    console.error(`record-verify: could not access "${target}": ${e.message}`);
    return 2;
  }

  // --- gather the record's full history (subjects+content only; no diffs/bodies beyond the record file itself) ---
  const rawHistory = await fileHistory(repoPath, recordPath);
  if (!rawHistory.length) {
    console.error(`record-verify: no history found for "${recordPath}" in ${target}`);
    return 2;
  }
  const history = [];
  for (const h of rawHistory) {
    const raw = await showFile(repoPath, h.sha, recordPath);
    let record;
    try { record = raw == null ? null : JSON.parse(raw); } catch { record = undefined; } // undefined = present but unparseable
    history.push({ ...h, date: h.committerDate.slice(0, 10), raw, record });
  }
  const head = history[history.length - 1];
  const headRecord = head.record;
  const currentHead = await headSha(repoPath);

  // --- amendments ledger, if any ---
  const amendmentsPath = values.amendments || headRecord?.amendments_url || defaultAmendmentsPath(recordPath);
  let ledger = null;
  try {
    const ledgerRaw = await showFile(repoPath, currentHead, amendmentsPath);
    if (ledgerRaw) ledger = JSON.parse(ledgerRaw);
  } catch { /* absent or unparseable — treated as no ledger */ }

  const findings = [];
  const evidence = [];
  const checksRun = [];
  const checksSkipped = [];

  // C1
  findings.push(...checkSchema(history, { since: values.since })); checksRun.push('C1-schema');
  // C9 (before C2, so C2 can cross-reference declared amendments)
  const { declaredTransitions, findings: c9 } = checkAmendments(ledger, history);
  findings.push(...c9); checksRun.push('C9-amendments');
  // C2
  findings.push(...checkAppend(history, { declaredTransitions, since: values.since })); checksRun.push('C2-append');
  // C3
  if (headRecord) findings.push(...checkContinuity(headRecord, cadence));
  checksRun.push('C3-continuity');
  // C4
  findings.push(...checkCadence(history, { maxAgeHours })); checksRun.push('C4-cadence');
  // C6b
  const incubation = checkIncubation(history);
  findings.push(...incubation.findings); checksRun.push('C6b-incubation');
  // C7
  if (headRecord) findings.push(...checkSanitizeRecord(headRecord, denylist));
  checksRun.push('C7-sanitize');
  // C8
  if (headRecord) findings.push(...checkConsistency(headRecord));
  checksRun.push('C8-consistency');
  // C10
  const { findings: c10 } = checkIdentity(history, allowedAuthors);
  findings.push(...c10); checksRun.push('C10-identity');

  // --- evidence-dependent checks: C5, C6 ---
  let revisionsCorroborated = 0;
  let witnessClaim = 'unknown';
  const ownerRepo = parseOwnerRepo(target);

  if (offline) {
    checksSkipped.push('C5-ancestry (offline)', 'C6-witness (offline)');
    evidence.push({ source: 'git-commit-dates', strength: 'self-asserted', coverage: `${history.length}/${history.length} (not relied upon for positive claims)` });
  } else {
    // C5: push-event chain + reachability, using GitHub if this is a GitHub target
    let pushEvents = [];
    if (ownerRepo) {
      try {
        pushEvents = await fetchPushEvents(ownerRepo.owner, ownerRepo.repo, { token: githubToken });
        evidence.push({ source: 'github-events', strength: 'platform-observed', coverage: `${pushEvents.length} push events` });
        findings.push(...checkPushChain(pushEvents, 'refs/heads/main'));
        findings.push(...checkPushChain(pushEvents, 'refs/heads/master'));
        checksRun.push('C5-ancestry');
      } catch (e) {
        checksSkipped.push(`C5-ancestry (${e.message})`);
      }
    } else {
      checksSkipped.push('C5-ancestry (not a github target)');
    }

    const cachedObserved = await readWitnessCache(cacheDir, ownerRepo?.owner || 'local', ownerRepo?.repo || basename(repoPath));
    const observedHeads = [
      ...pushEvents.map((e) => ({ sha: e.head, observedAt: e.createdAt, source: 'github-events' })),
      ...cachedObserved.map((c) => ({ sha: c.headSha, observedAt: c.observedAt, source: 'witness-cache' })),
    ];
    if (observedHeads.length) {
      findings.push(...await checkReachability(repoPath, currentHead, observedHeads));
    }
    evidence.push({ source: 'witness-cache', strength: 'third-party-archived', coverage: `${cachedObserved.length} prior observations` });

    // C6: wayback corroboration, if --url was given
    if (values.url) {
      try {
        const cdx = await fetchCdxSnapshots(values.url);
        evidence.push({ source: 'wayback', strength: 'third-party-archived', coverage: `${cdx.length} snapshots` });
        const w = await checkWitness(history, cdx, values.url);
        findings.push(...w.findings);
        revisionsCorroborated = w.revisionsCorroborated;
        witnessClaim = revisionsCorroborated > 0 ? 'pass' : (cdx.length ? 'fail' : 'unknown');
        findings.push(...checkBackdating(history, pushEvents));
        checksRun.push('C6-witness');
      } catch (e) {
        checksSkipped.push(`C6-witness (${e.message})`);
      }
    } else {
      checksSkipped.push('C6-witness (no --url given)');
    }

    // leave a trace for future rewrite detection, regardless of what else happened
    try {
      await appendWitnessCache(cacheDir, ownerRepo?.owner || 'local', ownerRepo?.repo || basename(repoPath), {
        observedAt: new Date(head.committerDate).toISOString ? head.committerDate : head.committerDate,
        headSha: currentHead,
        recordSha256: null,
        curveLen: headRecord?.equity_curve?.length ?? null,
        asOf: headRecord?.as_of ?? null,
        source: 'record-verify',
      });
    } catch { /* best-effort */ }
  }

  // --- assemble claims ---
  const hasError = (check) => findings.some((f) => f.check === check && f.severity === 'error');
  const claims = {
    append_only: hasError('C2') ? 'fail' : 'pass',
    unbroken: hasError('C3') ? 'fail' : 'pass',
    bounded: (hasError('C1') || hasError('C7')) ? 'fail' : 'pass',
    witnessed: witnessClaim,
  };

  const anyError = findings.some((f) => f.severity === 'error') || (values.strict && findings.some((f) => f.severity === 'warn'));
  const anyNonPassClaim = Object.values(claims).includes('fail');
  let verdict = 'PASS';
  if (anyError || anyNonPassClaim) verdict = 'FAIL';
  else if (findings.length) verdict = 'PASS_WITH_FINDINGS';
  if (claims.witnessed === 'unknown' && values['require-evidence']) verdict = 'INCONCLUSIVE';

  const longestGap = findings.filter((f) => f.check === 'C4' && /CADENCE-GAP/.test(f.message)).length
    ? Math.max(...findings.filter((f) => f.check === 'C4' && /CADENCE-GAP/.test(f.message)).map((f) => Number((/\((\d+)h\)/.exec(f.message) || [])[1] || 0)))
    : null;

  const report = {
    report_version: 'report.v1',
    verifier: { name: 'record-verify', version: pkg.version },
    subject: { target, record: recordPath, url: values.url || undefined, head: currentHead },
    generated_at: new Date().toISOString(),
    // --since is a disclosed scope, never a silent one: it travels with every
    // report format so a reader always sees what was left unjudged.
    scope: { since: values.since || null },
    verdict,
    claims,
    stats: {
      days_published: incubation.daysPublished,
      days_backfilled: incubation.daysBackfilled,
      days_witnessed: incubation.daysWitnessed,
      revisions: history.length,
      revisions_corroborated: revisionsCorroborated,
      longest_publication_gap_h: longestGap,
    },
    findings,
    evidence,
    checks_run: checksRun,
    checks_skipped: checksSkipped,
  };

  const out = values.format === 'json' ? formatJson(report)
    : values.format === 'verify-json' ? formatVerifyJson(report)
    : values.format === 'badge' ? formatBadge(report)
    : formatHuman(report);

  if (values.out) {
    const { writeFile, mkdir } = await import('node:fs/promises');
    await mkdir(join(values.out, '..'), { recursive: true }).catch(() => {});
    await writeFile(values.out, out + '\n');
  } else {
    console.log(out);
  }

  if (verdict === 'FAIL') return 1;
  if (verdict === 'INCONCLUSIVE') return 3;
  return 0;
}

function isLocalPath(t) {
  return t.startsWith('/') || t.startsWith('./') || t.startsWith('../') || t === '.';
}
function defaultAmendmentsPath(recordPath) {
  return recordPath.replace(/[^/]+$/, 'amendments.json');
}
function basename(p) {
  return p.split('/').filter(Boolean).pop() || 'repo';
}

main(process.argv.slice(2)).then((code) => process.exit(code)).catch((e) => {
  console.error('record-verify: unexpected error:', e.stack || e.message);
  process.exit(2);
});
