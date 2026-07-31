# Manual export — the zero-code collector

UNSUPPORTED EXAMPLE — see `README.md` in this directory.

You don't need a script. Most exchanges let you export an account statement
or balance history as CSV from their web UI, and reshaping that by hand into
`equity.csv` is a perfectly legitimate collector. It's the right starting
point if you want to see the whole pipeline work before automating anything.

## What to do

1. Export your account/balance history from the exchange UI as CSV.
2. Reshape it to exactly three columns — `timestamp,equity,flow` — oldest
   row first. A spreadsheet is fine for this.
3. Run `record-publish` against it (see `docs/adopt.md`).

## The honest tradeoffs

- **Flat candles.** One row per day gives you `open == high == low == close`
  — a visibly flat, low-detail curve. Not wrong, just less informative than
  hourly sampling, and anyone reading the chart can tell.
- **It won't happen on its own.** The record's entire value comes from being
  published *incrementally, before you know what comes next*. A manual step
  is a step you will eventually skip — and a gap in the record is exactly
  what `record-verify`'s continuity check (C3) is built to surface. If you
  intend to keep this up for months, automate it before you rely on it.
- **Backdating an export is not publishing.** Exporting six months of
  history today and committing it in one go is a *backfill*, not six months
  of record. That's fine and normal at launch — the incubation check (C6b)
  reports it plainly rather than hiding it — but it doesn't carry the
  "committed before the outcome was known" property that makes the rest of
  the record meaningful. Only days published going forward do.

## Don't forget `flow`

When you deposit or withdraw, that row's `flow` must carry the signed
amount. Left at `0`, a transfer becomes a spectacular fake winning (or
losing) day, and it will be in your published record before you notice.
