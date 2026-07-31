# record-kit

[![test](https://github.com/mochionxyz-beep/record-kit/actions/workflows/test.yml/badge.svg)](https://github.com/mochionxyz-beep/record-kit/actions/workflows/test.yml)

Publish a trading track record that cannot be retroactively altered — without
disclosing positions, sizes, symbols, venue, or identity. Verify anyone else's.

**Credible without being naked.**

This is not a "verified track record" tool. It cannot tell you whether a
number is real. What it can tell you — and prove, independently of the
publisher — is whether a published record has been **quietly changed since
it was published**. That is a smaller claim than "verified," and it is the
one this toolkit actually backs.

**Read [`CLAIMS.md`](CLAIMS.md) before anything else.** It states exactly
what a passing check does and does not establish.

## What you actually get

A **record** is one JSON file (`record.json` or `data/public.json`), published
by committing it to a public git repo — one commit per day, never rewritten.
That's the whole mechanism: git's own history *is* the audit trail.

- **If you want to publish your own** → follow Quick start below.
- **If you just want to check someone else's** → skip to "Auditing a record
  you didn't publish."
- **If you want the chart on your site** → skip to "Rendering it."

Requires Node.js ≥ 20 and git. Nothing else — no dependencies, no build step,
no account, no server.

## Quick start (publish your own)

**1. Get the code.** Not published to npm — clone it:
```
git clone https://github.com/mochionxyz-beep/record-kit.git
cd record-kit
```

**2. Make a plain equity file.** One row per snapshot: timestamp, account
equity, and any deposit/withdrawal (`flow`) at that moment. Save as `equity.csv`:
```csv
timestamp,equity,flow
2026-01-01T00:00:00Z,10000,10000
2026-01-02T00:00:00Z,10120,0
2026-01-03T00:00:00Z,10080,0
```
(`flow` matters — see `docs/adopt.md` before you skip it. A deposit without a
matching `flow` entry reads as a huge fake winning day.)

**3. Turn it into a record** (writes `data/public.json` by default — both
tools default to this path, so no flags needed below):
```
node publish/bin/record-publish.mjs equity.csv
```
Look at `data/public.json` — that's a spec-conformant `record.v1` file,
indexed to 100, with no dollar amounts anywhere in it.

**4. Commit it, in a git repo.** Any repo works for trying this out — your
own site repo, or a fresh one:
```
git init && git add data/public.json && git commit -m "data: day 1"
```
That's day one. **The record only becomes meaningful once this repo gets one
new commit per day, going forward, forever** — re-run step 3 daily (append
the day's new row to `equity.csv` first) and commit again. `record-publish`
can do the commit-and-push for you: add `--push --identity "Name <email>"`
to the command in step 3, and put the whole thing on a daily cron. See
`docs/adopt.md` for the daily-cron setup.

**5. Check it:**
```
node verify/bin/record-verify.mjs /path/to/your/repo --offline
```
Drop `--offline` and add `--url <public URL of record.json>` once it's live,
to unlock full corroboration (see `docs/verify.md`).

## Auditing a record you didn't publish

No cloning of this tool by the publisher required — you only need their repo:
```
git clone https://github.com/mochionxyz-beep/record-kit.git && cd record-kit
node verify/bin/record-verify.mjs owner/repo --url https://example.com/data/public.json
```
Or, if you have `npx` and don't want to clone by hand:
```
npx --yes github:mochionxyz-beep/record-kit owner/repo --url https://example.com/data/public.json
```
(No `record-verify` after the package spec — this package's `name` field
*is* `record-verify`, and npm resolves the matching bin automatically when
you don't ask for a different one. Adding the name back in makes npx treat
it as a second, unrelated package to install, which fails. To reach the
*other* bin, `record-publish`, instead use
`npx --yes --package=github:mochionxyz-beep/record-kit record-publish ...`.
This is the exact invocation `mochion-site`'s own CI uses — see
`.github/workflows/verify.yml` there for it running against real data.)

## Rendering it

Vendor the one file into your project — copy it, commit it, no CDN:
```html
<script type="module" src="verified-tape.js"></script>
<verified-tape src="data/public.json" verify-src="data/verify.json"></verified-tape>
```
`component/verified-tape.js` in this repo is the file to copy. See
`docs/theming.md` to match your site's look, and `docs/adopt.md` for wiring
`record-verify`'s output into `verify-src` so the integrity line actually renders.

## Non-goals (v0.1)

No exchange integration — see `docs/adopt.md` for the collector pattern
(you own the collector and the key; this toolkit never sees either). No
attestation of the underlying numbers (that's `zkTLS` / exchange-signed
data — real, unsolved, on the roadmap, not here). No hosted service, no npm
package yet.

## Status line, verbatim

> `N days unbroken · never rewritten · self-reported`

Never "verified." See `CLAIMS.md` for why that word is banned from every
report this toolkit produces.

## More

`SPEC.md` — the normative schema and protocol. `THREAT-MODEL.md` — the ways
to lie to this toolkit and what it does about each one (mostly, nothing).
`ROADMAP.md` — what's coming (little), what isn't (attestation), and why.
`docs/adopt.md` — the full walkthrough. `docs/verify.md` — every
`record-verify` flag. `docs/theming.md` — the component's CSS API.
`docs/migrating.md` — retrofitting this onto a project with existing history.

## License

MIT. See `LICENSE`.
