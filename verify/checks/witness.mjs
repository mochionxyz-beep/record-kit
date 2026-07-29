// C6 — third-party timestamp corroboration. Matches each revision's content
// against independent evidence (web-archive snapshots, the GitHub push log)
// so that a positive timestamp claim never rests on a git commit date alone
// (those are self-asserted — see THREAT-MODEL.md). Two counters this
// produces are NEVER summed by the reporter: days_published (from the
// record's own dates) and revisions_corroborated (independently witnessed).
//
// Matching is done on ACTUAL FETCHED, DECOMPRESSED snapshot bodies (see
// evidence/wayback.mjs fetchSnapshotBody) rather than the CDX API's own
// `digest` field — that field is a hash of whatever bytes the archive's
// crawler happened to store, which for a JSON endpoint behind a CDN is
// routinely gzip-compressed and therefore not directly comparable to a hash
// of our own (uncompressed) git blob. Trusting it produces false
// "unmatched" findings for perfectly ordinary, unaltered content — a
// mistake this toolkit made in its own early testing against its own
// reference record before this was caught.
import { sha1Base32, fetchSnapshotBody } from '../evidence/wayback.mjs';

const BACKDATE_SKEW_MS = 60 * 60 * 1000; // 1 hour — generous for normal CI latency

/**
 * @param {Array<{sha, date, raw, committerDate}>} history revisions with their exact committed bytes
 * @param {Array<{timestamp, digest}>} cdxSnapshots wayback CDX rows for the record's URL
 * @param {string} url the record's own URL, needed to actually fetch each snapshot's body
 * @param {{fetchImpl?: typeof fetch}} opts
 */
export async function checkWitness(history, cdxSnapshots, url, opts = {}) {
  const findings = [];
  const digestOf = new Map(history.map((h) => [sha1Base32(h.raw), h]));
  const corroboratedShas = new Set();

  for (const snap of cdxSnapshots) {
    let body;
    try {
      body = await fetchSnapshotBody(url, snap.timestamp, opts);
    } catch (e) {
      findings.push({
        id: `C6-fetcherror-${snap.timestamp}`,
        check: 'C6',
        severity: 'unknown',
        message: `WITNESS-FETCH-FAILED: could not retrieve the archived snapshot from ${fmtWaybackTs(snap.timestamp)} (${e.message}). Not counted either way.`,
        evidence: [{ source: 'wayback', strength: 'third-party-archived' }],
      });
      continue;
    }
    const match = digestOf.get(sha1Base32(body));
    if (!match) {
      findings.push({
        id: `C6-unmatched-${snap.timestamp}`,
        check: 'C6',
        severity: 'warn',
        message: `WITNESS-UNMATCHED: the archived body from ${fmtWaybackTs(snap.timestamp)} does not match the content of any known committed revision. Either the served file briefly differed from the committed blob (see SPEC.md §6), or this auditor's history is incomplete.`,
        evidence: [{ source: 'wayback', strength: 'third-party-archived' }],
      });
      continue;
    }
    const snapTime = parseWaybackTs(snap.timestamp);
    const commitTime = new Date(match.committerDate);
    if (snapTime < commitTime) {
      findings.push({
        id: `C6-timetravel-${snap.timestamp}`,
        check: 'C6',
        severity: 'error',
        message: `WITNESS-CONTRADICTED: an archive snapshot from ${fmtWaybackTs(snap.timestamp)} already shows the exact content committed at ${match.sha.slice(0, 7)}, whose own committer date is ${match.committerDate} — AFTER the snapshot. That should be impossible.`,
        evidence: [{ source: 'wayback', strength: 'third-party-archived' }],
      });
    } else {
      corroboratedShas.add(match.sha);
    }
  }

  return { findings, revisionsCorroborated: corroboratedShas.size };
}

/**
 * Backdating signal: a commit whose self-asserted committer date predates the
 * platform's own record of when it was pushed, by more than ordinary CI latency.
 * @param {Array<{sha, committerDate}>} history
 * @param {Array<{head, createdAt}>} pushEvents
 */
export function checkBackdating(history, pushEvents) {
  const findings = [];
  const pushTimeByHead = new Map(pushEvents.map((e) => [e.head, e.createdAt]));
  for (const h of history) {
    const pushedAt = pushTimeByHead.get(h.sha);
    if (!pushedAt) continue;
    const skew = new Date(pushedAt).getTime() - new Date(h.committerDate).getTime();
    if (skew > BACKDATE_SKEW_MS) {
      findings.push({
        id: `C6-backdate-${h.sha}`,
        check: 'C6',
        severity: 'warn',
        message: `WITNESS-BACKDATE-SIGNAL: ${h.sha.slice(0, 7)} claims committer date ${h.committerDate}, but GitHub recorded the push at ${pushedAt} — ${Math.round(skew / 60000)} minutes later than the commit claims to be. The commit date is self-asserted; the push time is not.`,
        evidence: [{ source: 'github-events', strength: 'platform-observed' }],
      });
    }
  }
  return findings;
}

function parseWaybackTs(ts) {
  // YYYYMMDDhhmmss -> Date
  const y = ts.slice(0, 4), mo = ts.slice(4, 6), d = ts.slice(6, 8), h = ts.slice(8, 10), mi = ts.slice(10, 12), s = ts.slice(12, 14);
  return new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}Z`);
}
function fmtWaybackTs(ts) {
  return parseWaybackTs(ts).toISOString();
}
