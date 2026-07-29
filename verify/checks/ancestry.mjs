// C5 — force-push / history-rewrite detection. Two independent signals:
// (1) the push-event chain (each push's `before` should equal the previous
// push's `head`, on the same ref — a break is either a force-push or an
// unobserved push, and we say which is ambiguous rather than guessing);
// (2) reachability — every head SHA this auditor (or a prior run, via the
// witness cache) has ever observed must still be an ancestor of HEAD. An
// orphaned SHA is unambiguous: something was rewritten.
import { isAncestor } from '../evidence/git.mjs';

/**
 * @param {Array<{createdAt, before, head, ref}>} pushEvents same-ref events, any order
 * @param {string} targetRef e.g. 'refs/heads/main'
 */
export function checkPushChain(pushEvents, targetRef) {
  const findings = [];
  const events = pushEvents.filter((e) => e.ref === targetRef).slice().sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (let i = 1; i < events.length; i++) {
    if (events[i].before !== events[i - 1].head) {
      findings.push({
        id: `C5-chain-${i}`,
        check: 'C5',
        severity: 'warn',
        message: `ANCESTRY-CHAIN-BREAK: push at ${events[i].createdAt} has before=${short(events[i].before)}, but the previous observed push ended at head=${short(events[i - 1].head)}. This is either a force-push or a push the platform's event log no longer retains (it has a retention window) — ambiguous from this evidence alone.`,
        evidence: [{ source: 'github-events', strength: 'platform-observed' }],
      });
    }
  }
  return findings;
}

/**
 * @param {string} repoPath local clone to check ancestry within
 * @param {string} currentHead
 * @param {Array<{sha, observedAt, source}>} observedHeads every head ever seen, from push events + witness cache
 */
export async function checkReachability(repoPath, currentHead, observedHeads) {
  const findings = [];
  const seen = new Set();
  for (const o of observedHeads) {
    if (!o.sha || seen.has(o.sha)) continue;
    seen.add(o.sha);
    const ok = await isAncestor(repoPath, o.sha, currentHead);
    if (!ok) {
      findings.push({
        id: `C5-orphan-${o.sha}`,
        check: 'C5',
        severity: 'error',
        message: `ANCESTRY-REWRITE: ${short(o.sha)}, observed at ${o.observedAt} (source: ${o.source}), is no longer an ancestor of the current HEAD. History was rewritten.`,
        evidence: [{ source: o.source, strength: o.source === 'witness-cache' ? 'third-party-archived' : 'platform-observed' }],
      });
    }
  }
  return findings;
}

function short(sha) { return sha ? sha.slice(0, 7) : '(unknown)'; }
