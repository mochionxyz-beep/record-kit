// GitHub's Events API is a server-side, platform-observed log — the publisher
// cannot retroactively edit it. It caps at roughly 300 events / 90 days
// (undocumented but empirically stable), which is why the witness cache
// (cache.mjs) exists to outlive it. See THREAT-MODEL.md, "force-push / rewrite
// git history".

/**
 * @returns {Promise<Array<{id, createdAt, before, head, ref}>>} PushEvents only, oldest first.
 */
export async function fetchPushEvents(owner, repo, { token, fetchImpl = fetch, perPage = 100, maxPages = 3 } = {}) {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'record-verify' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const events = [];
  for (let page = 1; page <= maxPages; page++) {
    const url = `https://api.github.com/repos/${owner}/${repo}/events?per_page=${perPage}&page=${page}`;
    const res = await fetchImpl(url, { headers });
    if (!res.ok) {
      if (res.status === 404 || res.status === 403) break; // private repo, no token, or rate-limited — degrade to unknown, not error
      throw new Error(`GitHub events API returned ${res.status}`);
    }
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    for (const e of batch) {
      if (e.type !== 'PushEvent') continue;
      const p = e.payload || {};
      events.push({ id: e.id, createdAt: e.created_at, before: p.before, head: p.head, ref: p.ref });
    }
    if (batch.length < perPage) break;
  }
  return events.reverse(); // oldest first
}
