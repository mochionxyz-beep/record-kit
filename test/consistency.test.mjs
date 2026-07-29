import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkConsistency } from '../verify/checks/consistency.mjs';

const fixturesDir = fileURLToPath(new URL('../fixtures/', import.meta.url));

test('checkConsistency reproduces the real day-return-definition finding on live Mochion data', () => {
  const real = JSON.parse(readFileSync(fixturesDir + 'mochion-live-2026-07-29.json', 'utf8'));
  const findings = checkConsistency(real);
  const daydef = findings.filter((f) => f.id.startsWith('C8-daydef'));
  assert.equal(daydef.length, 2, JSON.stringify(findings, null, 2)); // best_day_pct AND worst_day_pct
  assert.ok(daydef.every((f) => f.severity === 'warn'));
  assert.ok(daydef.some((f) => /best_day_pct/.test(f.message)));
  assert.ok(daydef.some((f) => /worst_day_pct/.test(f.message)));
});

test('checkConsistency finds max_drawdown_pct consistent on live Mochion data (the field that WAS computed correctly)', () => {
  const real = JSON.parse(readFileSync(fixturesDir + 'mochion-live-2026-07-29.json', 'utf8'));
  const findings = checkConsistency(real);
  assert.ok(!findings.some((f) => f.id === 'C8-max_drawdown_pct'), JSON.stringify(findings, null, 2));
});

test('checkConsistency: a clean synthetic record has no findings', () => {
  const rec = {
    basis: {},
    summary: { cumulative_return_pct: 3.0, max_drawdown_pct: -2.4510, best_day_pct: 3.5176, worst_day_pct: -1.4851 },
    equity_curve: [100.0, 102.0, 101.0, 99.5, 103.0].map((close, i) => ({ date: `d${i}`, open: close, high: close, low: close, close, value: close })),
  };
  const findings = checkConsistency(rec);
  assert.deepEqual(findings, []);
});

test('checkConsistency: declaring basis.day_return="index_points" clears the daydef warning', () => {
  const rec = {
    basis: { day_return: 'index_points' },
    summary: { cumulative_return_pct: 3.0, max_drawdown_pct: -2.4510, best_day_pct: 3.5, worst_day_pct: -1.5 },
    equity_curve: [100.0, 102.0, 101.0, 99.5, 103.0].map((close, i) => ({ date: `d${i}`, open: close, high: close, low: close, close, value: close })),
  };
  const findings = checkConsistency(rec);
  assert.deepEqual(findings, []);
});
