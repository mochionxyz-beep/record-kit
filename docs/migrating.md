# Retrofitting record-kit onto an existing project

If you already publish a track record and are adopting record-kit onto that
existing history, expect `record-verify` to show real findings on old
revisions. That is correct behavior, not a tool bug — and the temptation to
"fix" it is worth resisting. This page is that argument, made once, so you
don't have to re-derive it under pressure.

## Why old revisions will show errors

`record.v1` didn't exist when you published your earlier days. Concretely,
your history almost certainly:

- has no `"spec": "record.v1"` tag on any past revision (you haven't added
  it yet — adding it going forward is step one, below);
- may have carried extra fields the closed schema doesn't allow (a trade
  count, a win-rate, anything per-strategy);
- may not have anchored `equity_curve[0].open` to exactly 100 with the
  precision the spec now requires;
- may have used a `{date, value}` shape before you had OHLC data.

None of this is a defect in your record. It's evidence the spec is being
applied retroactively to history that predates it.

## The one thing you must NOT do about it

**Do not rewrite old commits to make them schema-conformant.** That is
exactly the append-only guarantee this entire toolkit exists to protect.
"Cleaning up" your history to pass `record-verify` more cleanly is a more
severe violation than the thing you'd be hiding — it's the literal action
`record-verify`'s headline check (C2) is built to catch. If you found this
page by reading a scary red FAIL and reaching for `git rebase`, stop.

## What to actually do

1. **Start conforming today, forward-only.** Add `"spec": "record.v1"` to
   your exporter's next publish. Old revisions keep whatever shape they had;
   new ones are clean. The schema check (C1) treats the first revision that
   declares `record.v1` as your adoption point: everything before it is
   summarized in one `PRE-ADOPTION` note, everything from it on must conform,
   and the latest revision must always declare `record.v1`. The append check only cares whether *your own past
   values* changed — it does not require your entire history to share one
   schema.
2. **If you have a genuine gap between old and new conventions** (a
   different index anchor, a dropped field, a re-based start date), write it
   into `amendments.json` (SPEC.md §7) — plainly, once, dated. This is what
   turns "the tool flagged something" into "the tool flagged something we
   already told you about." It does not erase the finding; it explains it.
3. **Use `--since <date>`** if you want a report that only judges
   revisions and transitions from a chosen date forward. The cutoff is not
   hidden: it is printed in every report and in `<verified-tape>`'s status
   line ("never rewritten since <date>"). Don't use it to hide the fact that
   older history predates the spec — an external auditor running the tool
   without that flag will still see the full picture, as they should.
4. **Expect a permanently non-zero historical footnote.** A project that
   adopted record-kit after months of unstructured history will show that
   forever — the pre-adoption stretch stays visibly rougher than the
   post-adoption stretch. That asymmetry is the honest record of when you
   started taking this seriously. It's a feature, in the sense that a
   project which retroactively smoothed it over would be lying about its
   own timeline.

## A worked example

record-kit's own test suite exercises this exact scenario against real
production data — see `fixtures/mochion-full-history-2026-07-29.json` and
`fixtures/mochion-amendments-2026-07-27.json`, and
`test/incubation-amendments-identity.test.mjs`. That record predates
`record.v1` entirely, carries a genuine backfill at launch, and one
disclosed mid-flight rebase. Running `record-verify` against it today
produces exactly the shape described above: real historical findings,
correctly downgraded where a matching amendment exists, and a clean bill of
health on everything that actually matters — no rewrite, no deleted day, no
force-push, ever. That's what a retrofit looks like when it's done honestly.
