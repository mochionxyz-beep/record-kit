import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validateRecord, validateAmendments } from '../src/schema.js';

const fixturesDir = fileURLToPath(new URL('../fixtures/', import.meta.url));

test('a minimal valid record passes', () => {
  const rec = {
    spec: 'record.v1',
    generated_at: '2026-01-02T00:00:00+00:00',
    since: '2026-01-01',
    as_of: '2026-01-02',
    days_live: 2,
    basis: { pnl: 'total account P&L, net of fees', scope: 'portfolio (aggregate)', returns: 'percent of account capital' },
    summary: { cumulative_return_pct: 1.0, max_drawdown_pct: 0, sharpe: null, best_day_pct: 1.0, worst_day_pct: 0 },
    equity_curve: [
      { date: '2026-01-01', open: 100, high: 100, low: 100, close: 100, value: 100 },
      { date: '2026-01-02', open: 100, high: 101, low: 100, close: 101, value: 101 },
    ],
    data_quality: { realized_reconciles: true },
  };
  const { valid, errors } = validateRecord(rec);
  assert.equal(valid, true, JSON.stringify(errors));
});

test('an unknown top-level field is rejected (the closed-schema guarantee)', () => {
  const rec = validRecordFixture();
  rec.venue = 'somewhere'; // exactly the kind of field the schema must have nowhere to put
  const { valid, errors } = validateRecord(rec);
  assert.equal(valid, false);
  assert.ok(errors.some((e) => e.path === '' && /unknown field "venue"/.test(e.message)));
});

test('an unknown nested field under basis is rejected', () => {
  const rec = validRecordFixture();
  rec.basis.venue = 'somewhere';
  const { valid, errors } = validateRecord(rec);
  assert.equal(valid, false);
  assert.ok(errors.some((e) => e.path === 'basis' && /unknown field "venue"/.test(e.message)));
});

test('a raw dollar figure smuggled into equity_curve is rejected by the closed candle schema', () => {
  const rec = validRecordFixture();
  rec.equity_curve[0].capital_usd = 48213.9;
  const { valid, errors } = validateRecord(rec);
  assert.equal(valid, false);
  assert.ok(errors.some((e) => /unknown field "capital_usd"/.test(e.message)));
});

test('since/as_of/days_live must match the curve', () => {
  const rec = validRecordFixture();
  rec.days_live = 99;
  const { valid, errors } = validateRecord(rec);
  assert.equal(valid, false);
  assert.ok(errors.some((e) => e.path === 'days_live'));
});

test('equity_curve[0].open must be exactly the index base, 100', () => {
  const rec = validRecordFixture();
  rec.equity_curve[0].open = 50;
  const { valid, errors } = validateRecord(rec);
  assert.equal(valid, false);
  assert.ok(errors.some((e) => e.path === 'equity_curve[0].open'));
});

test('low/high must bound open/close', () => {
  const rec = validRecordFixture();
  rec.equity_curve[1].high = 90; // below close (101)
  const { valid, errors } = validateRecord(rec);
  assert.equal(valid, false);
  assert.ok(errors.some((e) => e.path === 'equity_curve[1].high'));
});

test('the no_data shape validates on its own, minimal terms', () => {
  const { valid, errors } = validateRecord({ spec: 'record.v1', generated_at: '2026-01-01T00:00:00Z', status: 'no_data', note: 'waiting' });
  assert.equal(valid, true, JSON.stringify(errors));
});

test('Mochion\'s real, live, already-public record validates against record.v1 except for the spec version tag', () => {
  const real = JSON.parse(readFileSync(fixturesDir + 'mochion-live-2026-07-29.json', 'utf8'));
  const { valid, errors } = validateRecord(real);
  assert.equal(valid, false); // expected: it predates the spec tag
  assert.deepEqual(errors, [{ path: 'spec', message: 'must be exactly "record.v1"' }]);
  // and once the tag is added, it's fully conformant:
  const { valid: validWithTag, errors: errorsWithTag } = validateRecord({ spec: 'record.v1', ...real });
  assert.equal(validWithTag, true, JSON.stringify(errorsWithTag));
});

test('amendments.v1: a valid ledger passes', () => {
  const led = {
    spec: 'amendments.v1',
    record: 'data/public.json',
    amendments: [
      { date: '2026-07-16', commit: 'fecd121', type: 'rebase', affects: { from: '2026-06-01', to: '2026-07-14' }, summary: 'x', reason: 'y' },
    ],
  };
  const { valid, errors } = validateAmendments(led);
  assert.equal(valid, true, JSON.stringify(errors));
});

test('amendments.v1: an unknown amendment type is rejected', () => {
  const led = {
    spec: 'amendments.v1',
    record: 'data/public.json',
    amendments: [
      { date: '2026-07-16', commit: 'fecd121', type: 'vibes', affects: { from: '2026-06-01', to: '2026-07-14' }, summary: 'x', reason: 'y' },
    ],
  };
  const { valid, errors } = validateAmendments(led);
  assert.equal(valid, false);
  assert.ok(errors.some((e) => e.path === 'amendments[0].type'));
});

test('Mochion\'s real amendments ledger (shipped 2026-07-27) validates', () => {
  const real = JSON.parse(readFileSync(fixturesDir + 'mochion-amendments-2026-07-27.json', 'utf8'));
  const { valid, errors } = validateAmendments(real);
  assert.equal(valid, true, JSON.stringify(errors));
});

function validRecordFixture() {
  return JSON.parse(JSON.stringify({
    spec: 'record.v1',
    generated_at: '2026-01-02T00:00:00+00:00',
    since: '2026-01-01',
    as_of: '2026-01-02',
    days_live: 2,
    basis: { pnl: 'total account P&L, net of fees', scope: 'portfolio (aggregate)', returns: 'percent of account capital' },
    summary: { cumulative_return_pct: 1.0, max_drawdown_pct: 0, sharpe: null, best_day_pct: 1.0, worst_day_pct: 0 },
    equity_curve: [
      { date: '2026-01-01', open: 100, high: 100, low: 100, close: 100, value: 100 },
      { date: '2026-01-02', open: 100, high: 101, low: 100, close: 101, value: 101 },
    ],
    data_quality: { realized_reconciles: true },
  }));
}
