// Forward-only adoption (docs/migrating.md) and --since, both of which the
// docs promised and v0.1 didn't do: C1 failed every pre-record.v1 revision
// forever (+1 error per day for a record that hadn't adopted yet), and
// --since parsed but was never read. These tests pin the behaviour AND the
// disclosure: scoping is only honest if the report says it happened.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFixture } from '../fixtures/build-fixture.mjs';

const run = promisify(execFile);
const BIN = fileURLToPath(new URL('../verify/bin/record-verify.mjs', import.meta.url));

// closes[i] = day i+1's close; day 1 is the index base (100).
function rec(closes, { spec = true } = {}) {
  const n = closes.length;
  const r = {
    generated_at: `2026-01-0${n}T00:00:00Z`,
    since: '2026-01-01',
    as_of: `2026-01-0${n}`,
    days_live: n,
    basis: { pnl: 'total account P&L, net of fees', scope: 'portfolio (aggregate)', returns: 'percent of account capital' },
    summary: { cumulative_return_pct: 0, max_drawdown_pct: 0, sharpe: null, best_day_pct: 0, worst_day_pct: 0 },
    equity_curve: closes.map((c, i) => {
      const open = i ? closes[i - 1] : 100;
      return { date: `2026-01-0${i + 1}`, open, high: Math.max(open, c), low: Math.min(open, c), close: c, value: c };
    }),
    data_quality: { realized_reconciles: true },
  };
  return spec ? { spec: 'record.v1', ...r } : r;
}

async function verify(repo, args) {
  try {
    const { stdout } = await run('node', [BIN, repo, '--offline', '--format', 'json', ...args]);
    return JSON.parse(stdout);
  } catch (e) {
    if (e.code === 1) return JSON.parse(e.stdout);
    throw e;
  }
}

async function withRepo(revisions, fn) {
  const dir = await mkdtemp(join(tmpdir(), 'record-kit-adopt-'));
  try {
    const repo = join(dir, 'repo');
    await buildFixture(repo, revisions);
    return await fn(repo);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const c1 = (r) => r.findings.filter((f) => f.check === 'C1');

test('pre-adoption revisions are one note, not one error each', () =>
  withRepo([
    { date: '2026-01-01', record: rec([100], { spec: false }) },
    { date: '2026-01-02', record: rec([100, 101], { spec: false }) },
    { date: '2026-01-03', record: rec([100, 101, 102]) },
  ], async (repo) => {
    const r = await verify(repo, []);
    assert.equal(r.claims.bounded, 'pass');
    assert.deepEqual(c1(r).map((f) => f.severity), ['note']);
    assert.match(c1(r)[0].message, /PRE-ADOPTION: 2 revision\(s\)/);
  }));

test('a record whose HEAD never declares record.v1 still fails C1', () =>
  withRepo([
    { date: '2026-01-01', record: rec([100], { spec: false }) },
    { date: '2026-01-02', record: rec([100, 101], { spec: false }) },
  ], async (repo) => {
    const r = await verify(repo, []);
    assert.equal(r.claims.bounded, 'fail');
    assert.ok(c1(r).some((f) => f.severity === 'error' && /spec/.test(f.message)));
  }));

test('a non-conforming revision AFTER adoption is still an error', () =>
  withRepo([
    { date: '2026-01-01', record: rec([100]) },
    { date: '2026-01-02', record: { ...rec([100, 101]), win_rate_pct: 60 } },
    { date: '2026-01-03', record: rec([100, 101, 102]) },
  ], async (repo) => {
    const r = await verify(repo, []);
    assert.equal(r.claims.bounded, 'fail');
  }));

test('--since scopes C2, and the cutoff is disclosed in every format', () =>
  withRepo([
    { date: '2026-01-01', record: rec([100, 101]) },
    // day 2 edited (101 -> 105) while day 1 stays put: a genuine RETURN-EDIT
    { date: '2026-01-02', record: rec([100, 105, 106]) },
    { date: '2026-01-03', record: rec([100, 105, 106, 107]) },
  ], async (repo) => {
    const full = await verify(repo, []);
    assert.equal(full.claims.append_only, 'fail');
    assert.equal(full.scope.since, null);

    const scoped = await verify(repo, ['--since', '2026-01-03']);
    assert.equal(scoped.claims.append_only, 'pass');
    assert.equal(scoped.scope.since, '2026-01-03');
    assert.ok(scoped.findings.some((f) => /OUT-OF-SCOPE: 1 transition/.test(f.message)));

    let vj;
    try { vj = (await run('node', [BIN, repo, '--offline', '--format', 'verify-json', '--since', '2026-01-03'])).stdout; } catch (e) { vj = e.stdout; }
    assert.deepEqual(JSON.parse(vj).scope, { since: '2026-01-03' });

    let human;
    try { human = (await run('node', [BIN, repo, '--offline', '--since', '2026-01-03'])).stdout; } catch (e) { human = e.stdout; }
    assert.match(human, /scope: +judged from 2026-01-03/);
  }));

test('a malformed --since exits 2 instead of silently judging everything', () =>
  withRepo([{ date: '2026-01-01', record: rec([100]) }], async (repo) => {
    await assert.rejects(run('node', [BIN, repo, '--offline', '--since', 'last week']), (e) => {
      assert.equal(e.code, 2);
      assert.match(e.stderr, /--since must be a date/);
      return true;
    });
  }));
