# Running record-verify

```
record-verify <repo|path> [options]
```

`<repo|path>` is a local path, an `owner/repo` shorthand, or a full GitHub
URL. Local paths are read directly; anything else is cloned to a temp dir
(full history — a shallow clone can't support the append check).

## The essentials

```
record-verify owner/repo --url https://example.com/data/public.json
```

`--url` unlocks the archive-corroboration check (C6) and completes the
`witnessed` claim. Without it, `witnessed` reports `unknown`, honestly —
not `pass`.

## Wiring it into your own deploy

```
record-verify . --url https://example.com/data/public.json \
  --format verify-json --out data/verify.json
```

Run this on a **separate, scheduled** workflow — never the one that deploys
your record. A verifier bug must never be able to block the record itself
from publishing (this is exactly how Mochion wired it — see the migration
notes). `verify.json` is small; commit it, and point `<verified-tape verify-src="...">`
at it.

## Flags that matter

- `--offline` — skip every network-dependent check. `witnessed` becomes
  `unknown`; ancestry falls back to reachability within the local clone only.
  Use this for a fast local sanity check.
- `--require-evidence` — refuse a clean-looking verdict if evidence-gathering
  failed (network down, rate-limited). Verdict becomes `INCONCLUSIVE` rather
  than a false `PASS`. Use this in CI; skip it for casual local runs.
- `--since <date>` — only classify transitions on or after this date. Useful
  when retrofitting record-kit onto old history you don't want re-litigated
  every run (see `docs/migrating.md`).
- `--cadence daily|weekdays|weekly` — sets what "no gap" means for C3/C4.
- `--witness-cache <dir>` — defaults to `~/.record-verify/witness/`. Delete
  it and you lose this machine's own history of prior observations — don't,
  unless you mean to. See CLAIMS.md — this cache is what makes a rewrite
  detectable even after GitHub's own push-event log has aged out.
- `--strict` — promote warnings to the FAIL verdict. Off by default because
  a disclosed rebase or a benign catch-up gap is a `warn`, not a failure —
  turn this on only if your project wants zero tolerance for anything but a
  clean append.

## Reading a verdict

- **PASS** — no findings at all.
- **PASS_WITH_FINDINGS** — nothing rewritten, but something's worth reading
  (a disclosed amendment, a consistency mismatch, a stale HEAD).
- **FAIL** — an actual integrity violation: an undisclosed return-edit, a
  deleted middle day, a history rewrite, or (with `--strict`) any warning.
- **INCONCLUSIVE** — evidence-gathering failed and `--require-evidence` was
  set. Not a verdict on the record — a verdict on whether this run could
  reach one.

Two counters in every report are **never added together**:
`days_published` (claimed, from the record's own dates) and
`revisions_corroborated` (independently witnessed by a third party). Adding
them would silently smuggle a self-asserted number into a claim that's
supposed to rest on outside evidence.
