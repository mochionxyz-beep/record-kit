import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chainTWR } from '../publish/lib/twr.mjs';

function row(t, equity, flow = 0) { return { timestamp: new Date(t), equity, flow }; }

test('chainTWR: a deposit does not register as a gain (hand-verified)', () => {
  const rows = [row('2026-01-01', 1000, 1000), row('2026-01-02', 1100, 0), row('2026-01-03', 2100, 1000), row('2026-01-04', 2200, 0)];
  const out = chainTWR(rows);
  assert.equal(out.length, 4);
  assert.equal(out[0].index, 100);
  assert.ok(close(out[1].index, 110.0));
  assert.ok(close(out[2].index, 110.0), `deposit day should be flat, got ${out[2].index}`); // the deposit itself contributes ZERO return
  assert.ok(close(out[3].index, 115.238095));
});

test('chainTWR: a withdrawal does not register as a loss', () => {
  // withdraw 500 on day 2; underlying capital is flat otherwise
  const rows = [row('2026-01-01', 1000, 1000), row('2026-01-02', 500, -500), row('2026-01-03', 505, 0)];
  const out = chainTWR(rows);
  assert.ok(close(out[1].index, 100), `withdrawal itself should be flat, got ${out[1].index}`); // 500-(-500)=1000, 1000/1000-1=0
  assert.ok(close(out[2].index, 101.0)); // 505/500-1 = 1% real gain on the remaining capital
});

test('chainTWR: no flows at all reduces to tracking equity directly (equity[0]=100=index base)', () => {
  const rows = [row('2026-01-01', 100, 100), row('2026-01-02', 102, 0), row('2026-01-03', 101, 0)];
  const out = chainTWR(rows);
  assert.ok(close(out[1].index, 102));
  assert.ok(close(out[2].index, 101)); // no flows -> index telescopes to equity[i]/equity[0]*100 = equity[i]
});

test('chainTWR: empty input returns empty', () => {
  assert.deepEqual(chainTWR([]), []);
});

function close(a, b, eps = 1e-4) { return Math.abs(a - b) < eps; }
