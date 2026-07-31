# Collectors — reference snippets

**These are examples, not part of record-kit. They are unsupported.**

A collector is the thing that produces your `equity.csv`. record-kit
deliberately stops at that file — see `docs/adopt.md`, "the exchange
boundary." The short version:

> **You own the collector. It holds your API key. This toolkit never sees
> either one.**

That boundary is a design choice, not an omission. A tool that asked for
your exchange credentials would be asking for trust it hasn't earned, would
need per-venue maintenance forever, and would couple your public record to
your live trading infrastructure. A plain file avoids all three.

So these snippets exist to show the *shape* of the job — roughly 15–25 lines
each. Copy one, adapt it, own it. Nothing here is imported by record-kit,
tested by its suite, or maintained against API changes.

| File | What it shows | Needs a key? |
|---|---|---|
| `cex-poll.sh` | Polling a centralized exchange's balance endpoint on a cron | Yes — read-only |
| `onchain-read.mjs` | Reading an on-chain account's equity by address | **No** |
| `manual-export.md` | Exporting a statement by hand from an exchange UI | No |

## The output format, whichever route you take

One row per snapshot, oldest first:

```csv
timestamp,equity,flow
2026-01-01T00:00:00Z,10000,10000
2026-01-01T01:00:00Z,10012,0
2026-01-02T00:00:00Z,10480,2000
```

- **`timestamp`** — ISO 8601, UTC.
- **`equity`** — account value at that instant. Pick *one* convention and
  keep it (marked-to-market including unrealized / realized-only / wallet
  balance produce very different curves) — then declare it via
  `--basis-pnl`.
- **`flow`** — the signed deposit or withdrawal *at that instant*; `0` for
  almost every row. **Get this right.** A $2,000 deposit recorded with
  `flow: 0` becomes a spectacular fake winning day, and it will be in your
  published record before you notice.

## Two rules worth more than the code below

1. **Read-only API keys, always.** A collector only ever needs to read a
   balance. Never give it trade or withdrawal permission, and IP-allowlist
   it if the venue supports that.
2. **Poll frequency sets your candle quality.** Hourly gives real daily OHLC
   ranges. Once-a-day gives flat candles (`open == high == low == close`) —
   workable, just less informative, and visibly so on the chart.
