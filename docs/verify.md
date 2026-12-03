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
- `--since <date>` — judge only revisions (C1, schema) and transitions (C2,
  append) dated on or after this date. Earlier ones are counted in an
  `OUT-OF-SCOPE` note, never dropped silently, and the cutoff is printed in
  every report format (`scope.since` in JSON / verify-json, a `scope:` line
  in the human report, and in `<verified-tape>`'s status line). Useful when
  retrofitting record-kit onto old history (see `docs/migrating.md`). Other
  checks (continuity, cadence, witness, identity) are not scoped.
- `--cadence daily|weekdays|weekly` — sets what "no gap" means for C3/C4.
- `--witness-cache <dir>` — defaults to `~/.record-verify/witness/`. Delete
  it and you lose this machine's own history of prior observations — don't,
  unless you mean to. See CLAIMS.md — this cache is what makes a rewrite
  detectable even after GitHub's own push-event log has aged out.
- `--denylist <path>` — a newline-separated file of terms C7 should treat as
  leaks: venue names, strategy codenames, your own name. Blank lines and
  `#` comments are ignored. The closed schema already makes structured
  leaks impossible, but `basis.pnl` / `basis.scope` / `basis.note` are free
  text, and prose can carry a tell no schema catches — that's the gap this
  covers.
  **Keep the file outside the repo.** A committed list of the terms you're
  hiding is a perfect index of exactly what you're hiding (see
  `THREAT-MODEL.md`). It's a path rather than a CLI argument so the terms
  never reach your shell history or a CI log either.
  A missing file is a hard error (exit 2), not a silent skip — a typo'd path
  must never read as a clean pass.
- `--identity <emails>` — comma-separated author emails the record is
  expected to be published by; anything else is flagged by C10. A record
  legitimately published by more than one identity (say a human and a bot)
  should list both. Omit the flag to accept any author.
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
