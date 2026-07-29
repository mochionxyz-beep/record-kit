import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { outcome, tally, windowStats, cumulativeReturnPct } from '../src/rules.js';

const specDir = fileURLToPath(new URL('../spec/vectors/', import.meta.url));
const outcomeVectors = JSON.parse(readFileSync(specDir + 'outcome.json', 'utf8'));
const statsVectors = JSON.parse(readFileSync(specDir + 'stats.json', 'utf8'));

test('outcome() matches every delta_to_outcome vector', () => {
  for (const v of outcomeVectors.delta_to_outcome) {
    assert.equal(outcome(v.delta), v.expected, `delta=${v.delta}`);
  }
});

test('tally() matches every tally vector', () => {
  for (const v of outcomeVectors.tally) {
    const curve = v.closes ? v.closes.map((c) => ({ close: c })) : v.values.map((x) => ({ value: x }));
    assert.deepEqual(tally(curve, v.prevClose), v.expected, v.description);
  }
});

test('windowStats matches the basic-5-day stats vector', () => {
  const c = statsVectors.cases.find((x) => x.name === 'basic-5-day');
  const curve = c.closes.map((close) => ({ close }));
  const ws = windowStats(curve.slice(1), c.closes[0], 'close'); // prevClose seeds day 0

  assert.equal(round4(cumulativeReturnPct(curve)), c.expected.cumulative_return_pct);
  assert.equal(round4(ws.maxDrawdownPct), c.expected.max_drawdown_pct_close_basis);
  assert.equal(round4(ws.bestDayPct), c.expected.best_day_pct);
  assert.equal(round4(ws.worstDayPct), c.expected.worst_day_pct);
});

test('windowStats drawdown basis diverges close vs high, per vector', () => {
  const c = statsVectors.cases.find((x) => x.name === 'high-vs-close-drawdown-diverge');
  const curve = c.candles;
  const wsClose = windowStats(curve.slice(1), curve[0].close, 'close');
  const wsHigh = windowStats(curve.slice(1), curve[0].close, 'high');
  assert.equal(round4(wsClose.maxDrawdownPct), c.expected.max_drawdown_pct_close_basis);
  assert.equal(round4(wsHigh.maxDrawdownPct), c.expected.max_drawdown_pct_high_basis);
});

function round4(n) {
  return n == null ? n : Math.round(n * 10000) / 10000;
}
