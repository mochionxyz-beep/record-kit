// The very first thing anyone new to a CLI tries is --help. Both binaries
// must print usage and exit 0 — never crash with a raw parseArgs stack
// trace. (This is exactly what a fresh `git clone` + first run surfaced.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const verifyBin = fileURLToPath(new URL('../verify/bin/record-verify.mjs', import.meta.url));
const publishBin = fileURLToPath(new URL('../publish/bin/record-publish.mjs', import.meta.url));

test('record-verify --help prints usage and exits 0', async () => {
  const { stdout } = await run('node', [verifyBin, '--help']);
  assert.match(stdout, /record-verify <repo\|path>/);
  assert.match(stdout, /CLAIMS\.md/);
});

test('record-verify -h also works', async () => {
  const { stdout } = await run('node', [verifyBin, '-h']);
  assert.match(stdout, /record-verify <repo\|path>/);
});

test('record-verify with no args prints usage and exits 2 (not a crash)', async () => {
  await assert.rejects(run('node', [verifyBin]), (e) => {
    assert.equal(e.code, 2);
    assert.match(e.stderr, /record-verify <repo\|path>/);
    return true;
  });
});

test('record-publish --help prints usage and exits 0', async () => {
  const { stdout } = await run('node', [publishBin, '--help']);
  assert.match(stdout, /record-publish <input\.csv/);
  assert.match(stdout, /--identity/);
});

test('an unrecognized flag prints usage instead of a raw parseArgs stack trace', async () => {
  await assert.rejects(run('node', [verifyBin, '--this-flag-does-not-exist', 'x']), (e) => {
    assert.equal(e.code, 2);
    assert.match(e.stderr, /record-verify <repo\|path>/);
    assert.ok(!/at checkOptionUsage/.test(e.stderr), 'should not leak a raw Node stack trace to the user');
    return true;
  });
});
