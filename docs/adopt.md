# Adopting record-kit

Read `CLAIMS.md` first. This page assumes you already know what conformance
does and does not prove.

## The shape of it

```
your exchange → [your collector — holds the key, we never see it] → equity.csv → record-publish → record.json → <verified-tape> + record-verify
```

record-kit never touches your exchange. You own the collector; it just has
to produce a plain file.

## 1. Produce a `(timestamp, equity, flow)` file

CSV:
```csv
timestamp,equity,flow
2026-01-01T00:00:00Z,10000,10000
2026-01-01T01:00:00Z,10012,0
2026-01-02T00:00:00Z,10480,2000
```

- `equity` — your account's total value at that instant (pick ONE convention —
  marked-to-market including unrealized, or realized-only, or wallet balance —
  and say which in `--basis-pnl`; they produce very different curves).
- `flow` — a signed deposit/withdrawal that happened at that instant. **Get
  this right or every deposit reads as a fake winning day.** Most rows will
  have `flow: 0`.
- Hourly sampling gives you real daily OHLC ranges. Daily-only sampling gives
  you flat candles (open=high=low=close) — workable, just less informative.

**How you get this file is entirely up to you** — see `examples/collectors/`
for unsupported reference snippets (a CEX REST poll, an on-chain balance read
by address with no API key at all, or just exporting a CSV from your
exchange's UI by hand). None of them are part of record-kit; they exist to
show the pattern.

## 2. Publish it

```
npx record-publish equity.csv --out data/public.json --lag-days 1 --push
```

- `--lag-days 1` publishes through yesterday, not today — a common,
  reasonable settlement buffer (SPEC.md §6: a published day is final).
- `--push` commits with `TZ=UTC` and pushes. Without it, you commit yourself
  however you like — just never force-push the branch afterward (SPEC.md §6).
- Run this on a cron, daily, right after your collector writes the day's rows.

## 3. Render it

Vendor ONE file into your project (copy it, commit it — don't point at a
CDN):

```html
<script type="module" src="verified-tape.js"></script>
<verified-tape src="/data/public.json"></verified-tape>
```

That's a working chart with no integrity claim yet — it'll show
`N days published · self-reported`. See `docs/theming.md` to match your
site's look.

## 4. Verify it (yours, or anyone else's)

```
npx record-verify owner/repo --url https://example.com/data/public.json
```

Wire the JSON output into your own deploy so a `verify.json` sits next to
your record (see `docs/verify.md`), then point the component at it:

```html
<verified-tape src="/data/public.json" verify-src="/data/verify.json"></verified-tape>
```

Only then does the component render the audited status line — and only when
that report is fresh and every claim passed. See `CLAIMS.md` for exactly what
that line does and does not mean.

## The one thing worth getting right before you publish a single day

Decide your `basis.pnl` and `basis.scope` wording carefully — free text is
the one place the closed schema can't protect you (`SPEC.md` §8,
`THREAT-MODEL.md`, "slip a symbol into a free-text field"). Naming a
strategy, a venue, or a marking cadence in a sentence leaks exactly what the
rest of the format is built to hide.

## If you're retrofitting record-kit onto an existing project

Your history predates the spec. `record-verify` will show real errors on
old revisions — no `spec` tag, maybe an old schema shape, maybe an index
anchor that wasn't exactly 100. **That's expected, not a bug in the tool,
and not something to fix by rewriting history** (see `docs/migrating.md`).
Start conforming from today forward; yesterday stays honestly imperfect.
