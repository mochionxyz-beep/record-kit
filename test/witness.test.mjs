import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkWitness, checkBackdating } from '../verify/checks/witness.mjs';

// a mock fetch that serves a fixed body for a given timestamp, GZIP-COMPRESSED
// by default — deliberately exercising the exact decompression path that a
// real archive.org capture of a CDN-served JSON endpoint goes through.
function mockFetch(bodyByTimestamp, { gzip = true } = {}) {
  return async (url) => {
    const ts = /\/web\/(\d+)id_\//.exec(url)?.[1];
    const body = bodyByTimestamp[ts];
    if (body == null) return { ok: false, status: 404 };
    const zlib = await import('node:zlib');
    const buf = gzip ? zlib.gzipSync(Buffer.from(body)) : Buffer.from(body);
    return { ok: true, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
  };
}

test('checkWitness: a gzip-compressed snapshot matching a revision corroborates it (the real-world case)', async () => {
  const raw1 = JSON.stringify({ day: 1 });
  const history = [{ sha: 'a1', date: '2026-01-01', raw: raw1, committerDate: '2026-01-01T00:05:00Z' }];
  const cdx = [{ timestamp: '20260101001000' }]; // 5 min after commit — fine
  const fetchImpl = mockFetch({ '20260101001000': raw1 }, { gzip: true });
  const { findings, revisionsCorroborated } = await checkWitness(history, cdx, 'https://example.test/data/public.json', { fetchImpl });
  assert.deepEqual(findings, []);
  assert.equal(revisionsCorroborated, 1);
});

test('checkWitness: an uncompressed snapshot matching a revision also corroborates it', async () => {
  const raw1 = JSON.stringify({ day: 1 });
  const history = [{ sha: 'a1', date: '2026-01-01', raw: raw1, committerDate: '2026-01-01T00:05:00Z' }];
  const cdx = [{ timestamp: '20260101001000' }];
  const fetchImpl = mockFetch({ '20260101001000': raw1 }, { gzip: false });
  const { findings, revisionsCorroborated } = await checkWitness(history, cdx, 'https://example.test/data/public.json', { fetchImpl });
  assert.deepEqual(findings, []);
  assert.equal(revisionsCorroborated, 1);
});

test('checkWitness: a snapshot matching no known revision is WITNESS-UNMATCHED (warn, not error)', async () => {
  const history = [{ sha: 'a1', date: '2026-01-01', raw: JSON.stringify({ day: 1 }), committerDate: '2026-01-01T00:05:00Z' }];
  const cdx = [{ timestamp: '20260101001000' }];
  const fetchImpl = mockFetch({ '20260101001000': JSON.stringify({ day: 999 }) });
  const { findings } = await checkWitness(history, cdx, 'https://example.test/data/public.json', { fetchImpl });
  assert.equal(findings.length, 1);
  assert.equal(findings[0].severity, 'warn');
  assert.match(findings[0].message, /WITNESS-UNMATCHED/);
});

test('checkWitness: a snapshot that predates the commit it matches is WITNESS-CONTRADICTED (error)', async () => {
  const raw1 = JSON.stringify({ day: 1 });
  const history = [{ sha: 'a1', date: '2026-01-05', raw: raw1, committerDate: '2026-01-05T00:05:00Z' }];
  // an archive snapshot claims this exact content existed on 2026-01-01 — before the commit that created it
  const cdx = [{ timestamp: '20260101000000' }];
  const fetchImpl = mockFetch({ '20260101000000': raw1 });
  const { findings } = await checkWitness(history, cdx, 'https://example.test/data/public.json', { fetchImpl });
  assert.equal(findings.length, 1);
  assert.equal(findings[0].severity, 'error');
  assert.match(findings[0].message, /WITNESS-CONTRADICTED/);
});

test('checkWitness: a snapshot fetch failure is reported as unknown, not warn/error', async () => {
  const history = [{ sha: 'a1', date: '2026-01-01', raw: JSON.stringify({ day: 1 }), committerDate: '2026-01-01T00:05:00Z' }];
  const cdx = [{ timestamp: '20260101001000' }];
  const fetchImpl = async () => ({ ok: false, status: 503 });
  const { findings, revisionsCorroborated } = await checkWitness(history, cdx, 'https://example.test/data/public.json', { fetchImpl });
  assert.equal(findings.length, 1);
  assert.equal(findings[0].severity, 'unknown');
  assert.equal(revisionsCorroborated, 0);
});

test('checkBackdating: a commit whose claimed date precedes its own push time by hours is flagged', () => {
  const history = [{ sha: 'a1', committerDate: '2026-01-01T00:00:00Z' }];
  const pushEvents = [{ head: 'a1', createdAt: '2026-01-01T05:00:00Z' }]; // pushed 5h after it "claims" to be
  const findings = checkBackdating(history, pushEvents);
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /BACKDATE-SIGNAL/);
});

test('checkBackdating: ordinary CI latency (seconds) is not flagged', () => {
  const history = [{ sha: 'a1', committerDate: '2026-01-01T00:05:00Z' }];
  const pushEvents = [{ head: 'a1', createdAt: '2026-01-01T00:05:03Z' }];
  assert.deepEqual(checkBackdating(history, pushEvents), []);
});
