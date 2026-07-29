import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv } from '../publish/adapters/csv.mjs';
import { parseJson } from '../publish/adapters/json.mjs';
import { chainTWR } from '../publish/lib/twr.mjs';
import { bucketDaily } from '../publish/lib/bucket.mjs';
import { assembleRecord } from '../publish/lib/summary.mjs';
import { validateRecord } from '../src/schema.js';
import { checkConsistency } from '../verify/checks/consistency.mjs';

test('parseCsv: skips a header row and defaults flow to 0', () => {
  const rows = parseCsv('timestamp,equity,flow\n2026-01-01T00:00:00Z,1000,1000\n2026-01-02T00:00:00Z,1050,');
  assert.equal(rows.length, 2);
  assert.equal(rows[1].flow, 0);
  assert.equal(rows[1].equity, 1050);
});

test('parseJson: parses an array and sorts by timestamp', () => {
  const rows = parseJson(JSON.stringify([
    { timestamp: '2026-01-02T00:00:00Z', equity: 1050 },
    { timestamp: '2026-01-01T00:00:00Z', equity: 1000, flow: 1000 },
  ]));
  assert.equal(rows[0].equity, 1000);
  assert.equal(rows[1].equity, 1050);
});

test('end-to-end: CSV in -> a conformant, internally consistent record.v1 out', () => {
  const csv = [
    'timestamp,equity,flow',
    '2026-01-01T00:00:00Z,10000,10000',
    '2026-01-01T12:00:00Z,10100,0',
    '2026-01-02T00:00:00Z,10250,0',
    '2026-01-02T12:00:00Z,10200,0',
    '2026-01-03T00:00:00Z,12200,2000', // a mid-record deposit of 2000
    '2026-01-04T00:00:00Z,12300,0',
  ].join('\n');

  const rows = parseCsv(csv);
  const chained = chainTWR(rows);
  const candles = bucketDaily(chained);
  const record = assembleRecord(candles, {});

  const { valid, errors } = validateRecord(record);
  assert.equal(valid, true, JSON.stringify(errors));

  // the deposit must not appear as a fake gain in the curve
  const day3 = record.equity_curve.find((c) => c.date === '2026-01-03');
  const day2 = record.equity_curve.find((c) => c.date === '2026-01-02');
  const impliedReturn = (day3.close / day2.close - 1) * 100;
  assert.ok(Math.abs(impliedReturn) < 5, `day of the 2000 deposit on a 10250 base should not read as a huge gain, got ${impliedReturn}%`);

  // and it must pass record-verify's OWN consistency check — a freshly
  // published record must never fail the audit of its own numbers.
  const findings = checkConsistency(record);
  assert.deepEqual(findings, [], JSON.stringify(findings, null, 2));
});

test('end-to-end: --lag-days trims the most recent day(s)', () => {
  const rows = [
    { timestamp: new Date('2026-01-01T00:00:00Z'), equity: 100, flow: 100 },
    { timestamp: new Date('2026-01-02T00:00:00Z'), equity: 101, flow: 0 },
    { timestamp: new Date('2026-01-03T00:00:00Z'), equity: 102, flow: 0 },
  ];
  const candles = bucketDaily(chainTWR(rows));
  const record = assembleRecord(candles, {}, { lagDays: 1 });
  assert.equal(record.as_of, '2026-01-02'); // the most recent day (01-03) is lagged out
  assert.equal(record.days_live, 2);
});

test('assembleRecord: no candles produces the no_data shape', () => {
  const record = assembleRecord([], {});
  assert.equal(record.status, 'no_data');
});
