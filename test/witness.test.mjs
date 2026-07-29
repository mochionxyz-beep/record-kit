import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkWitness, checkBackdating } from '../verify/checks/witness.mjs';
import { sha1Base32 } from '../verify/evidence/wayback.mjs';

test('checkWitness: a snapshot matching a revision corroborates it, no findings', () => {
  const raw1 = JSON.stringify({ day: 1 });
  const history = [{ sha: 'a1', date: '2026-01-01', raw: raw1, committerDate: '2026-01-01T00:05:00Z' }];
  const cdx = [{ timestamp: '20260101001000', digest: sha1Base32(raw1) }]; // 5 min after commit — fine
  const { findings, revisionsCorroborated } = checkWitness(history, cdx);
  assert.deepEqual(findings, []);
  assert.equal(revisionsCorroborated, 1);
});

test('checkWitness: a snapshot matching no known revision is WITNESS-UNMATCHED (warn, not error)', () => {
  const history = [{ sha: 'a1', date: '2026-01-01', raw: JSON.stringify({ day: 1 }), committerDate: '2026-01-01T00:05:00Z' }];
  const cdx = [{ timestamp: '20260101001000', digest: 'SOMETHINGCOMPLETELYDIFFERENT' }];
  const { findings } = checkWitness(history, cdx);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].severity, 'warn');
  assert.match(findings[0].message, /WITNESS-UNMATCHED/);
});

test('checkWitness: a snapshot that predates the commit it matches is WITNESS-CONTRADICTED (error)', () => {
  const raw1 = JSON.stringify({ day: 1 });
  const history = [{ sha: 'a1', date: '2026-01-05', raw: raw1, committerDate: '2026-01-05T00:05:00Z' }];
  // an archive snapshot claims this exact content existed on 2026-01-01 — before the commit that created it
  const cdx = [{ timestamp: '20260101000000', digest: sha1Base32(raw1) }];
  const { findings } = checkWitness(history, cdx);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].severity, 'error');
  assert.match(findings[0].message, /WITNESS-CONTRADICTED/);
});

test('checkBackdating: a commit whose claimed date precedes its own push time by hours is flagged', () => {
  const history = [{ sha: 'a1', committerDate: '2026-01-01T00:00:00Z' }];
  const pushEvents = [{ head: 'a1', createdAt: '2026-01-01T05:00:00Z' }]; // pushed 5h after it "claims" to be
  const findings = checkBackdating(history, pushEvents);
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /BACKDATE-SIGNAL/);
});

test('checkBackdating: ordinary CI latency (seconds) is not flagged', () => {
  const history = [{ sha: 'a1', committerDate: '2026-01-01T00:05:00Z' }];
  const pushEvents = [{ head: 'a1', createdAt: '2026-01-01T00:05:03Z' }];
  assert.deepEqual(checkBackdating(history, pushEvents), []);
});
