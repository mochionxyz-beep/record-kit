// The Internet Archive's CDX API is a third-party, independently-operated
// witness — it has no relationship with the publisher and can't be asked to
// forget a snapshot. Its `digest` field is a base32-encoded SHA-1 of the
// captured response body, computed by the archive at capture time, which we
// can compare against a SHA-1 of our own committed revision without ever
// re-fetching the (potentially large, slow) archived body itself.
import { createHash } from 'node:crypto';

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
