// Git access via subprocess only — no native/libgit2 bindings, so the tool
// has no compiled dependency to break across platforms.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const RS = '\x1e'; // record separator, unlikely to appear in a commit subject

async function git(cwd, args) {
  const { stdout } = await run('git', args, { cwd, maxBuffer: 64 * 1024 * 1024 });
  return stdout;
}

/**
 * Full history of a single file, oldest first, with commit metadata.
 * Uses --follow so a renamed record file's history isn't silently truncated.
 */
export async function fileHistory(repoPath, recordPath) {
  const fmt = ['%H', '%aI', '%cI', '%an', '%ae', '%cn', '%ce'].join(RS);
  const out = await git(repoPath, ['log', '--follow', '--reverse', `--format=${fmt}`, '--', recordPath]);
  const lines = out.split('\n').filter(Boolean);
  return lines.map((l) => {
    const [sha, authorDate, committerDate, authorName, authorEmail, committerName, committerEmail] = l.split(RS);
    return { sha, authorDate, committerDate, authorName, authorEmail, committerName, committerEmail };
  });
}

/** The blob contents of a file at a given revision, or null if it didn't exist there. */
export async function showFile(repoPath, sha, recordPath) {
  try {
    return await git(repoPath, ['show', `${sha}:${recordPath}`]);
  } catch {
    return null;
  }
}

/** Is `sha` an ancestor of (or equal to) `head`? */
export async function isAncestor(repoPath, sha, head) {
  try {
    await git(repoPath, ['merge-base', '--is-ancestor', sha, head]);
    return true;
  } catch {
    return false;
  }
}

export async function headSha(repoPath) {
  return (await git(repoPath, ['rev-parse', 'HEAD'])).trim();
}

export async function catFileExists(repoPath, sha) {
  try {
    await git(repoPath, ['cat-file', '-e', sha]);
    return true;
  } catch {
    return false;
  }
}

/** Clone a remote (or use a local path as-is) to a working directory. Shallow=false — full history is the point. */
export async function ensureLocalRepo(target, workDir) {
  if (isLocalPath(target)) return target;
  const url = toCloneUrl(target);
  await run('git', ['clone', '--quiet', url, workDir], { maxBuffer: 64 * 1024 * 1024 });
  return workDir;
}

function isLocalPath(target) {
  return target.startsWith('/') || target.startsWith('./') || target.startsWith('../') || target === '.';
}

function toCloneUrl(target) {
  if (target.startsWith('http://') || target.startsWith('https://') || target.startsWith('git@')) return target;
  // owner/repo shorthand
  return `https://github.com/${target}.git`;
}

export function parseOwnerRepo(target) {
  const m = /github\.com[:/]([^/]+)\/([^/.]+)(\.git)?\/?$/.exec(target) || /^([^/]+)\/([^/]+)$/.exec(target);
  if (!m) return null;
  return { owner: m[1], repo: m[2].replace(/\.git$/, '') };
}
