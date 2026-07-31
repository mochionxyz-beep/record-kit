// UNSUPPORTED EXAMPLE — see README.md in this directory.
//
// Reads an on-chain account's equity by address and appends one row to
// equity.csv. NO API KEY AT ALL — the data is public, which makes this the
// simplest collector to run and the easiest to reason about: there is no
// secret for this script to leak.
//
// The tradeoff runs the other way, though, and it's worth understanding
// before choosing this route: if your address is publicly known, your
// positions are too. record-kit's whole point is publishing a record
// WITHOUT disclosing positions — an on-chain address discloses them by
// construction. That's a coherent choice, just a different one.
//
//   node onchain-read.mjs 0xYourAddress >> ~/equity.csv
//   (cron it hourly; add the header row once, by hand)
import { appendFile } from 'node:fs/promises';

const address = process.argv[2];
if (!address) {
  console.error('usage: node onchain-read.mjs <address>   [OUT=~/equity.csv]');
  process.exit(2);
}

// --- adapt to your venue ------------------------------------------------
// Most on-chain perp venues expose a public "account state" POST endpoint.
// Substitute the URL, request body, and response path for yours.
const ENDPOINT = 'https://api.example-onchain-venue.com/info';
const BODY = { type: 'accountState', user: address };
const readEquity = (json) => Number(json?.marginSummary?.accountValue);
// ------------------------------------------------------------------------

const res = await fetch(ENDPOINT, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(BODY),
});
if (!res.ok) {
  console.error(`onchain-read: endpoint returned ${res.status}`);
  process.exit(1);
}

const equity = readEquity(await res.json());
// Refuse to write garbage: a failed parse must never land in the record as
// 0 or NaN — that silently corrupts the curve, and the record is append-only.
if (!Number.isFinite(equity) || equity <= 0) {
  console.error(`onchain-read: refusing to append implausible equity '${equity}'`);
  process.exit(1);
}

// flow is 0 for a routine read. On a day you deposit or withdraw, record that
// signed amount instead — leaving it 0 turns the transfer into a fake gain.
const row = `${new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')},${equity},0\n`;

const out = process.env.OUT;
if (out) await appendFile(out, row);
else process.stdout.write(row);
