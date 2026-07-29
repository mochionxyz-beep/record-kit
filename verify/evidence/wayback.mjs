// The Internet Archive's CDX API is a third-party, independently-operated
// witness — it has no relationship with the publisher and can't be asked to
// forget a snapshot. Its `digest` field is a base32-encoded SHA-1 of the
// EXACT BYTES the archive's crawler received and stored — which, for a JSON
// endpoint served through a CDN, is very often gzip-compressed. That digest
// is therefore usually NOT comparable to a SHA-1 of our own (uncompressed)
// git blob without either matching the origin's exact gzip encoder settings
// (fragile — compression is not byte-deterministic across encoders/levels)
// or fetching the actual archived body and decompressing it ourselves, which
// is what this module does. The CDX row is still useful as a cheap index of
// WHEN snapshots exist; the actual comparison happens on fetched, decoded bytes.
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

/**
 * @returns {Promise<Array<{timestamp, digest, statusCode, length}>>} oldest first.
 */
export async function fetchCdxSnapshots(url, { fetchImpl = fetch } = {}) {
  const cdxUrl = `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(url)}&output=json&fl=timestamp,digest,statuscode,length`;
  const res = await fetchImpl(cdxUrl);
  if (!res.ok) throw new Error(`Wayback CDX API returned ${res.status}`);
  const rows = await res.json();
  if (!Array.isArray(rows) || rows.length < 2) return [];
  const [, ...data] = rows; // first row is the header
  return data.map(([timestamp, digest, statusCode, length]) => ({ timestamp, digest, statusCode, length: Number(length) }));
}

/**
 * Fetches the actual archived body for one snapshot (the `id_` modifier
 * returns the original bytes, unrewritten by the Wayback UI), transparently
 * decompressing if the stored bytes are gzip (checked by magic bytes, not by
 * a trusted header — the archive doesn't reliably echo Content-Encoding).
 * @returns {Promise<string>} decoded text content
 */
export async function fetchSnapshotBody(url, timestamp, { fetchImpl = fetch } = {}) {
  const snapUrl = `https://web.archive.org/web/${timestamp}id_/${url}`;
  const res = await fetchImpl(snapUrl);
  if (!res.ok) throw new Error(`Wayback snapshot fetch returned ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const isGzip = buf.length > 2 && buf[0] === 0x1f && buf[1] === 0x8b;
  const decoded = isGzip ? gunzipSync(buf) : buf;
  return decoded.toString('utf8');
}

/** SHA-1, base32-encoded the way the Wayback CDX API represents its digest field. */
export function sha1Base32(content) {
  const sha1 = createHash('sha1').update(content).digest();
  return base32Encode(sha1);
}

const B32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Encode(buf) {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}
