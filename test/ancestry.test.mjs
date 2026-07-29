import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildFixture, rewriteHistory, cleanup } from '../fixtures/build-fixture.mjs';
import { checkReachability, checkPushChain } from '../verify/checks/ancestry.mjs';
import { headSha } from '../verify/evidence/git.mjs';

test('checkReachability: a clean, un-rewritten history has no findings', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'record-kit-anc-clean-'));
  try {
    const commits = await buildFixture(dir, [
      { date: '2026-01-01', record: { equity_curve: [{ date: '2026-01-01', open: 100, high: 100, low: 100, close: 100, value: 100 }] } },
      { date: '2026-01-02', record: { equity_curve: [{ date: '2026-01-01', open: 100, high: 100, low: 100, close: 100, value: 100 }, { date: '2026-01-02', open: 100, high: 101, low: 100, close: 101, value: 101 }] } },
    ]);
    const head = await headSha(dir);
    const observed = commits.map((c) => ({ sha: c.sha, observedAt: c.date, source: 'witness-cache' }));
    const findings = await checkReachability(dir, head, observed);
    assert.deepEqual(findings, []);
  } finally {
    await cleanup(dir);
  }
});

test('checkReachability: a force-push that orphans a previously-observed commit is caught', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'record-kit-anc-rewrite-'));
  try {
    const original = await buildFixture(dir, [
      { date: '2026-01-01', record: { equity_curve: [{ date: '2026-01-01', open: 100, high: 100, low: 100, close: 100, value: 100 }] } },
      { date: '2026-01-02', record: { equity_curve: [{ date: '2026-01-01', open: 100, high: 100, low: 100, close: 100, value: 100 }, { date: '2026-01-02', open: 100, high: 101, low: 100, close: 101, value: 101 }] } },
      { date: '2026-01-03', record: { equity_curve: [{ date: '2026-01-01', open: 100, high: 100, low: 100, close: 100, value: 100 }, { date: '2026-01-02', open: 100, high: 101, low: 100, close: 101, value: 101 }, { date: '2026-01-03', open: 101, high: 102, low: 101, close: 102, value: 102 }] } },
    ]);
    // an auditor observed and cached the ORIGINAL tip before the rewrite happened
    const observedBeforeRewrite = [{ sha: original[2].sha, observedAt: '2026-01-03', source: 'witness-cache' }];

    // now the publisher rewrites: reset to commit 1, and push a DIFFERENT day 2
    const { orphanedTip } = await rewriteHistory(dir, original, 1, [
      { date: '2026-01-02', record: { equity_curve: [{ date: '2026-01-01', open: 100, high: 100, low: 100, close: 100, value: 100 }, { date: '2026-01-02', open: 100, high: 90, low: 89, close: 90, value: 90 }] } },
    ]);

    const newHead = await headSha(dir);
    assert.notEqual(newHead, orphanedTip);
    const findings = await checkReachability(dir, newHead, observedBeforeRewrite);
    assert.equal(findings.length, 1);
    assert.equal(findings[0].severity, 'error');
    assert.match(findings[0].message, /ANCESTRY-REWRITE/);
  } finally {
    await cleanup(dir);
  }
});

test('checkPushChain: a clean chain has no findings', () => {
  const events = [
    { ref: 'refs/heads/main', createdAt: '2026-01-01T00:00:00Z', before: 'aaa', head: 'bbb' },
    { ref: 'refs/heads/main', createdAt: '2026-01-02T00:00:00Z', before: 'bbb', head: 'ccc' },
  ];
  assert.deepEqual(checkPushChain(events, 'refs/heads/main'), []);
});

test('checkPushChain: a break in the chain is flagged (ambiguous: force-push OR log retention)', () => {
  const events = [
    { ref: 'refs/heads/main', createdAt: '2026-01-01T00:00:00Z', before: 'aaa', head: 'bbb' },
    { ref: 'refs/heads/main', createdAt: '2026-01-02T00:00:00Z', before: 'zzz', head: 'ccc' }, // doesn't chain from bbb
  ];
  const findings = checkPushChain(events, 'refs/heads/main');
  assert.equal(findings.length, 1);
  assert.equal(findings[0].severity, 'warn');
  assert.match(findings[0].message, /CHAIN-BREAK/);
});
