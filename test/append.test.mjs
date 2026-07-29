import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { classifyTransition, classifySchemaShrink, checkAppend } from '../verify/checks/append.mjs';

const specDir = fileURLToPath(new URL('../spec/vectors/', import.meta.url));
const vectors = JSON.parse(readFileSync(specDir + 'append.json', 'utf8'));

function toCurve(dateCloseMap) {
  return Object.entries(dateCloseMap).map(([date, close]) => ({ date, open: close, high: close, low: close, close, value: close }));
}

test('classifyTransition matches every append.json vector', () => {
  for (const c of vectors.cases) {
    if (c.name === 'schema-shrink') continue; // handled separately below
    const result = classifyTransition(toCurve(c.A), toCurve(c.B));
    assert.deepEqual(result.classifications, [c.expected.classification], c.name);
    if (c.expected.classification === 'REBASE') {
      assert.ok(Math.abs(result.rebase.shift - c.expected.shift) < 1e-6, `${c.name}: shift`);
    }
    if (c.expected.classification === 'RESCALE') {
      assert.ok(Math.abs(result.rescale.ratio - c.expected.ratio) < 1e-6, `${c.name}: ratio`);
    }
    if (c.expected.classification === 'TRIM') {
      assert.deepEqual(result.removedDates, c.expected.trimmed, `${c.name}: trimmed dates`);
    }
    if (c.expected.classification === 'RETURN-EDIT') {
      assert.deepEqual(result.returnEdit.changedDates.sort(), c.expected.changed_dates.slice().sort(), `${c.name}: changed dates`);
    }
  }
});

test('classifySchemaShrink matches the schema-shrink vector', () => {
  const c = vectors.cases.find((x) => x.name === 'schema-shrink');
  const result = classifySchemaShrink(c.summaryA, c.summaryB);
  assert.equal(result.detected, true);
  assert.deepEqual(result.keysRemoved.sort(), c.expected.keys_removed.slice().sort());
});

test('checkAppend: a pure append across a 3-revision history yields no findings', () => {
  const history = [
    { sha: 'a1', date: '2026-01-01', record: { equity_curve: toCurve({ '2026-01-01': 100 }), summary: {} } },
    { sha: 'a2', date: '2026-01-02', record: { equity_curve: toCurve({ '2026-01-01': 100, '2026-01-02': 101 }), summary: {} } },
    { sha: 'a3', date: '2026-01-03', record: { equity_curve: toCurve({ '2026-01-01': 100, '2026-01-02': 101, '2026-01-03': 102 }), summary: {} } },
  ];
  const findings = checkAppend(history);
  assert.deepEqual(findings, []);
});

test('checkAppend: an undeclared rebase is a warn, a declared one is a note', () => {
  const history = [
    { sha: 'b1', date: '2026-01-01', record: { equity_curve: toCurve({ '2026-01-01': 100, '2026-01-02': 102 }), summary: {} } },
    { sha: 'b2', date: '2026-01-02', record: { equity_curve: toCurve({ '2026-01-01': 99.52, '2026-01-02': 101.52 }), summary: {} } },
  ];
  const undeclared = checkAppend(history);
  assert.equal(undeclared.length, 1);
  assert.equal(undeclared[0].severity, 'warn');

  const declared = checkAppend(history, { declaredTransitions: new Set(['b2']) });
  assert.equal(declared.length, 1);
  assert.equal(declared[0].severity, 'note');
});

test('checkAppend: a return-edit is ALWAYS error, even when declared', () => {
  const history = [
    { sha: 'c1', date: '2026-01-01', record: { equity_curve: toCurve({ '2026-01-01': 100, '2026-01-02': 102 }), summary: {} } },
    { sha: 'c2', date: '2026-01-02', record: { equity_curve: toCurve({ '2026-01-01': 100, '2026-01-02': 105 }), summary: {} } },
  ];
  const declared = checkAppend(history, { declaredTransitions: new Set(['c2']) });
  assert.equal(declared.length, 1);
  assert.equal(declared[0].severity, 'error');
  assert.match(declared[0].message, /RETURN-EDIT/);
});

test('checkAppend: a day deleted from the middle is always error', () => {
  const history = [
    { sha: 'd1', date: '2026-01-03', record: { equity_curve: toCurve({ '2026-01-01': 100, '2026-01-02': 101, '2026-01-03': 102 }), summary: {} } },
    { sha: 'd2', date: '2026-01-04', record: { equity_curve: toCurve({ '2026-01-01': 100, '2026-01-03': 102, '2026-01-04': 103 }), summary: {} } },
  ];
  const findings = checkAppend(history);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].severity, 'error');
  assert.match(findings[0].message, /GAP-DELETED/);
});
