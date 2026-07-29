import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bucketDaily } from '../publish/lib/bucket.mjs';

function pt(t, index) { return { timestamp: new Date(t), index }; }

test('bucketDaily: day 1 opens at exactly the index base', () => {
  const candles = bucketDaily([pt('2026-01-01T00:00Z', 100), pt('2026-01-01T12:00Z', 103), pt('2026-01-01T23:00Z', 101)]);
  assert.equal(candles.length, 1);
  assert.equal(candles[0].open, 100);
  assert.equal(candles[0].close, 101);
  assert.equal(candles[0].high, 103);
  assert.equal(candles[0].low, 100);
});

test('bucketDaily: day N+1 opens at day N\'s close, never gapping', () => {
  const candles = bucketDaily([
    pt('2026-01-01T00:00Z', 100), pt('2026-01-01T23:00Z', 105),
    pt('2026-01-02T01:00Z', 104), pt('2026-01-02T23:00Z', 107),
  ]);
  assert.equal(candles.length, 2);
  assert.equal(candles[0].close, 105);
  assert.equal(candles[1].open, 105); // no gap
  assert.equal(candles[1].high, 107);
  assert.equal(candles[1].low, 104);
});

test('bucketDaily: OHLC invariant (low <= min(open,close) <= max(open,close) <= high) always holds', () => {
  const candles = bucketDaily([
    pt('2026-01-01T00:00Z', 100), pt('2026-01-01T06:00Z', 90), pt('2026-01-01T18:00Z', 110), pt('2026-01-01T23:00Z', 95),
  ]);
  const c = candles[0];
  assert.ok(c.low <= Math.min(c.open, c.close));
  assert.ok(Math.max(c.open, c.close) <= c.high);
});

test('bucketDaily: empty input returns empty', () => {
  assert.deepEqual(bucketDaily([]), []);
});
