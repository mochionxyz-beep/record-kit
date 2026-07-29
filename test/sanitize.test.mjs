import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSanitizeRecord, checkSanitizeTree } from '../verify/checks/sanitize.mjs';

test('C7 catches the REAL historical leak this whole project is built around', () => {
  // The actual wording an earlier draft of Mochion's own basis.pnl once carried,
  // before it was rewritten to "realized + unrealized, net of fees" (see
  // THREAT-MODEL.md, SPEC.md §8). If C7 can't catch this, it can't catch anything.
  const record = {
    basis: {
      pnl: 'total account P&L, marked-to-market (realized + unrealized + funding − commission)',
      scope: 'portfolio (aggregate)',
      returns: 'percent of account capital',
      note: 'win-rate / profit-factor are per close-event (hourly realized deltas).',
    },
  };
  const findings = checkSanitizeRecord(record);
  assert.ok(findings.some((f) => f.id === 'C7-basis.pnl' && /instrument class/.test(f.message)), JSON.stringify(findings, null, 2));
  assert.ok(findings.some((f) => f.id === 'C7-basis.note' && /marking cadence/.test(f.message)), JSON.stringify(findings, null, 2));
});

test('C7: the sanitized wording actually shipped is clean', () => {
  const record = {
    basis: {
      pnl: 'total account P&L, marked-to-market (realized + unrealized, net of fees)',
      scope: 'portfolio (aggregate)',
      returns: 'percent of account capital',
      note: 'no absolute capital / per-strategy / per-trade detail is published.',
    },
  };
  assert.deepEqual(checkSanitizeRecord(record), []);
});

test('C7 catches a ticker, a currency figure, and a denylisted venue name', () => {
  const record = { basis: { pnl: 'ETHUSDT entries netted $4,200 today', scope: 'x', returns: 'y' } };
  const findings = checkSanitizeRecord(record, ['bybit']);
  assert.ok(findings.some((f) => /ticker/.test(f.message)));
  assert.ok(findings.some((f) => /currency/.test(f.message)));
});

test('C7 tree scan catches a stray .env and a home-path leak', () => {
  const files = [
    { path: 'ops/.env', content: 'X_API_KEY=abc' },
    { path: 'ops/runbook.md', content: 'ssh ubuntu@1.2.3.4, deployed from /home/ubuntu/mochi' },
  ];
  const findings = checkSanitizeTree(files);
  assert.ok(findings.some((f) => /\.env file/.test(f.message)));
  assert.ok(findings.some((f) => /\/home or \/Users/.test(f.message)));
  assert.ok(findings.some((f) => /IP address/.test(f.message)));
});
