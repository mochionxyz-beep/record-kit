// Materializes a real, throwaway git repository from a list of revisions,
// with fully controlled commit dates — demonstrating, deliberately, that
// GIT_AUTHOR_DATE / GIT_COMMITTER_DATE are ordinary environment variables
// and that no report in this toolkit may treat them as trustworthy on their
// own (see THREAT-MODEL.md, "backdate commits"). Used only by this repo's
// own test suite; ships no filesystem/network access beyond a temp dir.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

const run = promisify(execFile);

async function git(cwd, args, env = {}) {
  const { stdout } = await run('git', args, { cwd, env: { ...process.env, ...env } });
  return stdout.trim();
}

/**
 * @param {string} dir - working directory (caller creates/owns it, e.g. via mkdtemp)
 * @param {Array<{date:string, time?:string, record:object, message?:string, author?:{name:string,email:string}, extraFiles?:Record<string,string>}>} revisions
 * @param {{recordPath?:string}} opts
 * @returns {Promise<Array<{sha:string, date:string}>>}
 */
export async function buildFixture(dir, revisions, opts = {}) {
  const recordPath = opts.recordPath || 'data/public.json';
  await mkdir(join(dir, recordPath, '..'), { recursive: true }).catch(() => {});
  await mkdir(dir, { recursive: true });
  await git(dir, ['init', '--quiet', '--initial-branch=main']);
  await git(dir, ['config', 'user.name', 'fixture']);
  await git(dir, ['config', 'user.email', 'fixture@example.invalid']);

  const commits = [];
  for (const rev of revisions) {
    const full = join(dir, recordPath);
    await mkdir(join(full, '..'), { recursive: true });
    await writeFile(full, JSON.stringify(rev.record, null, 2) + '\n');
    for (const [rel, content] of Object.entries(rev.extraFiles || {})) {
      const p = join(dir, rel);
      await mkdir(join(p, '..'), { recursive: true });
      await writeFile(p, content);
    }
    await git(dir, ['add', '-A']);
    const iso = `${rev.date}T${rev.time || '00:05:00'}+00:00`;
    const authorName = rev.author?.name || 'fixture-bot';
    const authorEmail = rev.author?.email || 'bot@example.invalid';
    await git(
      dir,
      ['commit', '--quiet', '-m', rev.message || 'data: daily update', `--author=${authorName} <${authorEmail}>`],
      { GIT_AUTHOR_DATE: iso, GIT_COMMITTER_DATE: iso }
    );
    const sha = await git(dir, ['rev-parse', 'HEAD']);
    commits.push({ sha, date: rev.date });
  }
  return commits;
}

/**
 * Simulates a history rewrite: hard-resets to `keepCount` commits from the
 * start, then appends `newRevisions` on top — so the original tip commits
 * become orphaned (no longer an ancestor of the new HEAD). Returns the
 * original tip sha (what a prior observer would have recorded) and the new
 * commits.
 */
export async function rewriteHistory(dir, originalCommits, keepCount, newRevisions, opts = {}) {
  const orphanedTip = originalCommits[originalCommits.length - 1].sha;
  const keepSha = originalCommits[keepCount - 1].sha;
  await git(dir, ['reset', '--hard', keepSha]);
  const added = await buildFixture(dir, newRevisions, opts);
  return { orphanedTip, added };
}

export async function cleanup(dir) {
  await rm(dir, { recursive: true, force: true });
}
