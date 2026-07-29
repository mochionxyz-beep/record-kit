// Integration test against REAL production data: the actual transition
// mochion-site made in commit fecd121 (2026-07-16) — 4 leading days trimmed
// and the remaining 44 days re-based by a constant shift. This is the
// transition that motivated the amendments-ledger design in the first
// place (see SPEC.md §7 and the plan's finding ①). If the classifier can't
// correctly read its own motivating example, nothing else here matters.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyTransition, checkAppend } from '../verify/checks/append.mjs';
import { buildFixture, cleanup } from '../fixtures/build-fixture.mjs';

const fixturesDir = fileURLToPath(new URL('../fixtures/', import.meta.url));
const { before, after } = JSON.parse(readFileSync(fixturesDir + 'mochion-fecd121-transition.json', 'utf8'));

test('classifyTransition detects TRIM+REBASE on the real 2026-07-16 Mochion transition', () => {
  const t = classifyTransition(before.equity_curve, after.equity_curve);
  assert.deepEqual(t.classifications.sort(), ['REBASE', 'TRIM'].sort());
  assert.equal(t.trimPosition, 'head');
  assert.equal(t.removedDates.length, 4);
  assert.deepEqual(t.removedDates, ['2026-05-28', '2026-05-29', '2026-05-30', '2026-05-31']);
  assert.equal(t.commonDates.length, 44);
  // real shift was -0.4847 to -0.4846 (float rounding across days) — assert it landed in that band
  assert.ok(t.rebase.detected);
  assert.ok(t.rebase.shift < -0.48 && t.rebase.shift > -0.49, `shift was ${t.rebase.shift}`);
});

test('daily returns survive the rebase (this is WHY it is a rebase and not a return-edit)', () => {
  const A = new Map(before.equity_curve.map((c) => [c.date, c.close]));
  const B = new Map(after.equity_curve.map((c) => [c.date, c.close]));
  const common = before.equity_curve.map((c) => c.date).filter((d) => B.has(d));
  let maxDivergence = 0;
  for (let i = 1; i < common.length; i++) {
    const retA = A.get(common[i]) / A.get(common[i - 1]) - 1;
    const retB = B.get(common[i]) / B.get(common[i - 1]) - 1;
    maxDivergence = Math.max(maxDivergence, Math.abs(retA - retB));
  }
  // a rounding-level divergence (< 0.02 percentage points), not a real return change
  assert.ok(maxDivergence < 0.0002, `max daily-return divergence was ${maxDivergence}`);
});

test('end-to-end: undeclared reports warn; the real shipped amendments.json downgrades it to note', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'record-kit-fecd121-'));
  try {
    const commits = await buildFixture(dir, [
      { date: '2026-07-15', record: before },
      { date: '2026-07-16', record: after, message: 'data: daily tape update' },
    ]);
    const history = [
      { sha: commits[0].sha, date: '2026-07-15', record: before },
      { sha: commits[1].sha, date: '2026-07-16', record: after },
    ];

    const undeclared = checkAppend(history);
    const severities = undeclared.map((f) => f.severity);
    assert.ok(severities.includes('warn'), JSON.stringify(undeclared, null, 2));
    assert.ok(!severities.includes('error'), 'a benign rebase must never be error-severity');

    const declared = checkAppend(history, { declaredTransitions: new Set([commits[1].sha]) });
    assert.ok(declared.every((f) => f.severity !== 'warn'), JSON.stringify(declared, null, 2));
    assert.ok(declared.some((f) => f.severity === 'note' && /REBASE/.test(f.message)));
    assert.ok(declared.some((f) => f.severity === 'note' && /TRIM/.test(f.message)));
  } finally {
    await cleanup(dir);
  }
});
