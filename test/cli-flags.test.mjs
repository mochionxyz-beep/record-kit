// --denylist and --identity were implemented in the checks but unreachable
// from the CLI for the whole of v0.1: record-verify hardcoded `[]` and `null`
// respectively. A designed-but-unusable feature is worse than no feature, so
// these tests assert the flags actually change the verdict — not merely that
// they parse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFixture } from '../fixtures/build-fixture.mjs';

const run = promisify(execFile);
const BIN = fileURLToPath(new URL('../verify/bin/record-verify.mjs', import.meta.url));

function rec(days, note) {
  return {
    spec: 'record.v1',
    generated_at: `2026-01-0${days}T00:00:00Z`,
    since: '2026-01-01',
    as_of: `2026-01-0${days}`,
    days_live: days,
    basis: { pnl: 'total account P&L, net of fees', scope: 'portfolio (aggregate)', returns: 'percent of account capital', note },
    summary: { cumulative_return_pct: 0, max_drawdown_pct: 0, sharpe: null, best_day_pct: 0, worst_day_pct: 0 },
    equity_curve: Array.from({ length: days }, (_, i) => ({ date: `2026-01-0${i + 1}`, open: 100, high: 100, low: 100, close: 100, value: 100 })),
    data_quality: { realized_reconciles: true },
  };
}

/** record-verify exits non-zero on findings, so capture output either way. */
async function verify(args) {
  try {
    const { stdout } = await run('node', [BIN, ...args]);
    return stdout;
  } catch (e) {
    return e.stdout || '';
  }
}

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'record-kit-flags-'));
  await buildFixture(join(dir, 'repo'), [
    { date: '2026-01-01', record: rec(1, 'executed on Nebula Exchange'), author: { name: 'bot', email: 'bot@example.invalid' } },
    { date: '2026-01-02', record: rec(2, 'executed on Nebula Exchange'), author: { name: 'stranger', email: 'stranger@elsewhere.invalid' } },
  ]);
  return dir;
}

test('--denylist: a venue name in free text is invisible without the flag, caught with it', async () => {
  const dir = await fixture();
  try {
    const repo = join(dir, 'repo');
    const without = await verify([repo, '--offline']);
    assert.ok(!/denylisted/.test(without), 'baseline should not flag it — the closed schema cannot see into prose');

    const listPath = join(dir, 'denylist.txt');
    await writeFile(listPath, 'Nebula Exchange\n# comments and blank lines are ignored\n\n');
    const withFlag = await verify([repo, '--offline', '--denylist', listPath]);
    assert.match(withFlag, /SANITIZE-FREETEXT: basis\.note contains a denylisted term \("Nebula Exchange"\)/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('--identity: an unexpected author is invisible without the flag, flagged with it', async () => {
  const dir = await fixture();
  try {
    const repo = join(dir, 'repo');
    const without = await verify([repo, '--offline']);
    assert.ok(!/UNEXPECTED-AUTHOR/.test(without), 'baseline accepts any author');

    const withFlag = await verify([repo, '--offline', '--identity', 'bot@example.invalid']);
    assert.match(withFlag, /IDENTITY-UNEXPECTED-AUTHOR:.*stranger@elsewhere\.invalid/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('--identity accepts a comma-separated list, and declaring both authors clears the finding', async () => {
  const dir = await fixture();
  try {
    const out = await verify([join(dir, 'repo'), '--offline', '--identity', 'bot@example.invalid, stranger@elsewhere.invalid']);
    assert.ok(!/UNEXPECTED-AUTHOR/.test(out), out);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a missing --denylist file exits 2 rather than silently ignoring it', async () => {
  const dir = await fixture();
  try {
    await assert.rejects(
      run('node', [BIN, join(dir, 'repo'), '--offline', '--denylist', join(dir, 'nope.txt')]),
      (e) => {
        // silently continuing here would mean a typo'd path reads as a clean pass —
        // exactly the false confidence this toolkit exists to prevent
        assert.equal(e.code, 2);
        assert.match(e.stderr, /could not read --denylist/);
        return true;
      }
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
