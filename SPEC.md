# record.v1 — the record schema and publishing protocol

Status: **normative**. This document describes a *publishing protocol*, not
an *attestation protocol*. If you have not read `CLAIMS.md`, read it before
this — it defines what conformance to this spec does and does not prove.

## §0 Scope

A record published under `record.v1` is a daily, percent-indexed equity
curve plus summary statistics, published incrementally to an append-only,
publicly readable transport (in practice: a git repository hosted somewhere
with a server-side push log). This spec defines the file, the invariants it
must satisfy, and the rules for publishing it. It says nothing about how the
underlying numbers were produced, and enforces nothing about their truth.

## §1 What this proves — and what it does not

See `CLAIMS.md` in full. Restated here because it governs every decision
below: this spec optimizes for **verifiable non-alteration** and **bounded
disclosure**, not for authenticity. Where those two goals would conflict
with a stronger-sounding but unbacked claim, this spec chooses the weaker,
true claim every time.

## §2 Roles

- **Publisher** — controls the record repository and the account it
  describes (unverified — see `THREAT-MODEL.md`, "trade one account,
  publish another").
- **Record repository** — the append-only transport. A git repository in
  practice; the protocol only requires "append-only, with a server-side
  event log an auditor can independently query."
- **Record file** — the JSON document described in §3, at a stable path
  within the repository.
- **Witnesses** — parties independent of the publisher who can attest to
  having observed specific bytes at a specific time: the hosting platform's
  push-event log, public web archives, and any auditor who has previously
  run `record-verify` and retained its witness cache.
- **Auditor** — anyone running `record-verify` against the repository. Needs
  no relationship with, or permission from, the publisher.

## §3 The record file

Recommended filename: `record.json`. `data/public.json` is a permitted
alias for implementations migrating from an existing path (Mochion keeps
its own path this way — aliasing the filename is free; changing the schema
underneath it is not).

The schema is a **closed allow-list**. This is the actual sanitization
mechanism (see §8) — not a filter applied to values, but a shape that has
nowhere to put a value that shouldn't be there. **Any key not defined below
makes the record non-conforming.**

```jsonc
{
  "spec": "record.v1",
  "generated_at": "2026-07-27T00:00:00+00:00",
  "since": "2026-06-01",
  "as_of": "2026-07-26",
  "days_live": 56,
  "published_since": "2026-07-10",
  "basis": {
    "pnl": "total account P&L, marked-to-market (realized + unrealized, net of fees)",
    "scope": "portfolio (aggregate)",
    "returns": "percent of account capital",
    "drawdown": "close-to-close, peak to trough",
    "day_return": "percent",
    "note": "no absolute capital / per-strategy / per-trade detail is published."
  },
  "summary": {
    "cumulative_return_pct": 12.88,
    "max_drawdown_pct": -2.38,
    "sharpe": 6.0,
    "best_day_pct": 2.20,
    "worst_day_pct": -1.02
  },
  "equity_curve": [
    { "date": "2026-06-01", "open": 100.0, "high": 100.0, "low": 100.0, "close": 100.0, "value": 100.0 }
  ],
  "monthly_returns_pct": [
    { "month": "2026-06", "return_pct": 4.8 }
  ],
  "data_quality": {
    "realized_reconciles": true
  },
  "amendments_url": "data/amendments.json"
}
```

The no-data shape, before a first day exists:

```json
{ "spec": "record.v1", "generated_at": "…", "status": "no_data", "note": "…" }
```

### Field notes

| Field | Type | Notes |
|---|---|---|
| `spec` | string | `"record.v1"`. Required. Lets a consumer refuse to guess at an unfamiliar version. |
| `generated_at` | ISO 8601 datetime, UTC | When this file was produced. May be zeroed to a coarser precision by the publisher (an exact publish instant is itself a correlation key); doing so does not affect conformance. |
| `since` | ISO 8601 date | Must equal `equity_curve[0].date`. The index-100 anchor. |
| `as_of` | ISO 8601 date | Must equal `equity_curve[-1].date`. |
| `days_live` | integer | Must equal `equity_curve.length`. |
| `published_since` | ISO 8601 date, optional | The date publication *began* (i.e., the first commit that contained this record), if different from `since`. Lets a consumer compute the witnessed-vs-backfilled split without cloning the repository. Absent ⇒ unknown, not ⇒ zero. |
| `basis.pnl` | string | Describes the P&L basis in the abstract. MUST NOT name a P&L component more specific than "realized/unrealized/fees" (naming funding, borrow, or rebates discloses instrument class — see §8) and MUST NOT name a marking cadence (discloses operating tempo). |
| `basis.scope` | string | e.g. `"portfolio (aggregate)"`. MUST NOT be per-strategy or per-symbol. |
| `basis.drawdown` | string, optional | Declares which drawdown convention is in use (§5). Default if absent: close-to-close. |
| `basis.day_return` | string, optional | Declares whether `best_day_pct`/`worst_day_pct` are `"percent"` returns or `"index_points"` deltas (§5). Default if absent: `"percent"`. **Publishers indexing to 100 frequently compute this field as an index-point delta by mistake — it agrees with the percent-return definition only while the index is near 100. If your exporter was written before this field existed, check which one it actually computes before declaring it.** |
| `summary.*` | number \| null | May be `null` before enough history exists (e.g. `sharpe`). |
| `equity_curve[].date` | ISO 8601 date | Strictly increasing, one entry per calendar day (subject to a disclosed cadence — see §6), unique. |
| `equity_curve[].open/high/low/close` | number | Indexed to `since` = 100. `low ≤ min(open,close) ≤ max(open,close) ≤ high`. |
| `equity_curve[].value` | number | Must equal `close`. Retained for line-chart consumers that don't want to branch on OHLC vs. single-value records. |
| `monthly_returns_pct` | array | Derived, non-normative convenience field. Consumers should recompute from `equity_curve` if precision matters. |
| `data_quality.realized_reconciles` | boolean | `false` ⇒ the newest snapshot's realized P&L did not match the publisher's own ledger at generation time. A consumer displaying this record MUST render a caveat when `false`. The record is still published — this is a quality flag, not a refusal to publish. |
| `amendments_url` | string, optional | Path to this record's amendments ledger (§7), if one exists. |

## §4 Invariants (MUST)

- `equity_curve[0].open == 100` (the index base).
- `since == equity_curve[0].date`, `as_of == equity_curve[-1].date`, `days_live == equity_curve.length`.
- Dates strictly increasing, no duplicates.
- No absolute currency anywhere in the file (enforced by the closed schema having no field for it).
- Portfolio-aggregate only — no per-strategy, per-symbol, or per-venue breakdown.
- `as_of` may lag the true present by a publisher-chosen delay (Mochion uses one day); the spec does not mandate a specific lag, only that it be constant and disclosed if non-zero.

## §5 Definitions

These are the ones every implementation gets wrong at least once. Pin them.

- **`cumulative_return_pct`** = `(close[-1] / 100 − 1) × 100`.
- **`max_drawdown_pct`** (default: **close-to-close**) = `min` over `t` of `(close[t] − running_peak_close[t]) / running_peak_close[t] × 100`, where `running_peak_close[t]` is the maximum close seen up to and including `t`. Expressed negative or zero.
  A publisher MAY instead compute drawdown against the running peak of the daily **high** rather than the close (a stricter, more negative number). Either is conformant — but `basis.drawdown` MUST declare which, because the two are not comparable across records. On a real record these differed by 1.5 percentage points (−2.38 vs −3.84) — this is not a rounding-level difference and silently mixing conventions across two records makes them look falsely comparable.
- **`best_day_pct` / `worst_day_pct`** (default: **percent return**) = `max`/`min` over `t` of `(close[t] / close[t−1] − 1) × 100`, where `close[t−1]` for `t = 0` is the record's `prevClose` context (100, or the prior window's close — see §5.1).
  **This is a percent return, not an index-point delta.** A publisher indexing to 100 will get index-point deltas and percent returns that look identical near the start of a record (`close ≈ 100 ⇒ Δclose ≈ Δ%`) and silently diverge as the index moves away from 100. If your best/worst day is computed as `max(close[t] − close[t−1])` rather than `max(close[t]/close[t−1] − 1) × 100`, you are publishing the wrong field under the right name. Declare `basis.day_return: "index_points"` rather than leave it undeclared if you cannot fix the underlying computation immediately — an honestly labeled wrong convention is conformant; a silently mislabeled one is not.
- **Day outcome** (green/red/flat — used for rendering and tallying, not published as a field): `green` if `close[t] − close[t−1] > FLAT_EPS`, `red` if `< −FLAT_EPS`, else `flat`. `FLAT_EPS = 0.05` index points. Basis is **close vs. previous close**, never open-vs-close of the same candle. Normative values live in `spec/params.json`; conformance vectors in `spec/vectors/outcome.json`.
- **Numeric tolerance** `τ` for equality comparisons = `max(10^−d, 1e-9)` where `d` is the record's published decimal precision (infer from the file: count decimal places actually used). Delta/derived-value comparisons use `2τ`.

### §5.1 Window seeding

Any stat computed "over a window" (e.g. a trailing-30-day return) needs a
`prevClose` to anchor its first delta. Seed it from the close immediately
preceding the window if one exists in the full curve, else from 100. This
avoids an artificial `flat` or undefined first day at every window
boundary.

## §6 The publishing protocol

1. **One commit per publication.** A commit that updates the record touches
   only files under the record's directory (plus, optionally, its
   amendments ledger — see §7).
2. **A published day is final.** If a settlement/reconciliation window is
   needed before a day's numbers are firm, publish through `as_of = T − 2`
   rather than publishing `T − 1` provisionally and revising it the next
   day. There is no "provisional" status for a published day under this
   spec — publishing it means it is final, and §7 amendments exist
   precisely so that "we were wrong" has a place to go that isn't silent
   revision.
3. **Never force-push, rewrite, or squash** the branch the record is
   published on.
4. **`TZ=UTC`** for every commit that touches the record. Use a stable,
   declared author identity (or identities — a record may legitimately be
   published by more than one, e.g. a human and an automated bot; declare
   all of them).
5. **The served file must be byte-identical to the committed blob.** No
   minification, no whitespace normalization, no transform between the git
   blob and the HTTP response. This is what makes a web-archive content
   digest comparable to a git blob hash at all (§6, C6 in the verifier).
6. **Amendments are committed atomically with the change they describe** —
   the same commit that alters a previously-published figure adds the
   corresponding entry to `amendments.json` (§7). An amendment disclosed in
   a later commit than the change itself is still better than none, but the
   verifier reports the gap as a "disclosure latency," and it is not zero.
7. **Recommended, not required:** request an independent web-archive
   snapshot of the record file's own URL (not just the page that embeds it)
   on every publish. This is the cheapest way to manufacture third-party
   witness evidence, and it costs one best-effort HTTP request.

## §7 Amendments

`amendments.json` (or the path named by `amendments_url`), spec
`amendments.v1`, itself append-only:

```json
{
  "spec": "amendments.v1",
  "record": "data/public.json",
  "amendments": [
    {
      "date": "2026-07-16",
      "commit": "fecd121",
      "type": "rebase",
      "affects": { "from": "2026-06-01", "to": "2026-07-14" },
      "summary": "one sentence, no jargon",
      "reason": "why, in plain language"
    }
  ]
}
```

`type` is one of: `backfill` (days published all at once, predating
publication), `trim` (leading or trailing days removed), `rebase` (index
levels shifted by re-anchoring `since`), `rescale` (index levels shifted by
a multiplicative re-basing), `correction` (a value was wrong and is now
right), `schema` (fields added or removed).

**The rule that gives this section teeth:** an append violation the
verifier detects (§ C2, in `record-verify`) that has **no matching
amendments entry** is an integrity failure — full stop, regardless of how
innocuous the actual change was. One that **has** a matching entry is a
**disclosed amendment**: still reported, still visible, but classified and
explained rather than flagged as a violation. The single exception is a
change to an already-published day's *return* (as opposed to its *level* —
see the REBASE/RETURN-EDIT distinction in `record-verify`'s append check):
that stays a failure even when declared, because a declaration does not
un-change a number someone already relied on.

## §8 Sanitization — and what "sanitization" actually means here

The closed schema (§3) is the mechanism, not a regex run over the numbers.
An OHLC float has no capacity to smuggle a symbol or a venue; the way a
schema leaks is by having an *extra field* that shouldn't exist, and the
closed-allow-list rule is what makes an extra field a conformance failure
rather than a judgment call.

Regex-style scanning is still useful, but only in the two places where the
schema can't help, because they're prose rather than structure:

- **The free-text fields** — `basis.pnl`, `basis.scope`, `basis.note`. This
  is not a hypothetical: an earlier draft of a real record's `basis.pnl`
  read *"realized + unrealized + funding − commission,"* which discloses a
  perpetual-futures / funding-carry strategy through word choice alone,
  with zero structured fields involved. Naming a P&L component more
  specific than realized/unrealized/fees discloses instrument class; naming
  a marking cadence (e.g. "marked each hour") discloses operating tempo.
  Say what the aggregate is and what its scope is; say nothing about how it
  was assembled.
- **The rest of the repository** — a stray `.env`, an API key in a script,
  a hostname in a README. None of this has anything to do with the record
  file's own schema, but it defeats the point of publishing a sanitized
  record if the surrounding repo isn't sanitized too.

## §9 Conformance

An implementation conforms to `record.v1` if every record it produces
validates against `spec/record.v1.schema.json` and passes every vector in
`spec/vectors/`.

## §10 Versioning

`record.v1` is frozen as specified. Additive, optional fields may appear
under `record.v1.x`. Any removal, type change, or change to a MUST-invariant
requires `record.v2` and a new `spec` value — a consumer that only
understands `v1` should refuse to render a `v2` record rather than guess.
