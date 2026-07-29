// The witness cache — this auditor's own append-only observation log.
// GitHub's push-event log ages out after ~90 days; a web archive can have
// gaps or outages. Every `record-verify` run appends one line here, so a
// history rewrite that happens AFTER anyone has ever audited this repo is
// still detectable, indefinitely, on whatever machine ran the check. It
// costs nothing and needs no cron — just running the tool leaves a trace.
import { mkdir, appendFile, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

export function defaultCacheDir() {
  return join(homedir(), '.record-verify', 'witness');
}

function cacheFile(cacheDir, owner, repo) {
  return join(cacheDir, `${owner}-${repo}.jsonl`);
}

/** @returns {Promise<Array<{observedAt, headSha, recordSha256, curveLen, asOf, source}>>} */
export async function readWitnessCache(cacheDir, owner, repo) {
  try {
    const content = await readFile(cacheFile(cacheDir, owner, repo), 'utf8');
    return content.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  } catch {
    return [];
  }
}

export async function appendWitnessCache(cacheDir, owner, repo, entry) {
  await mkdir(cacheDir, { recursive: true });
  await appendFile(cacheFile(cacheDir, owner, repo), JSON.stringify(entry) + '\n');
}
