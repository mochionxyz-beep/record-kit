# Threat model — how to lie to this toolkit

An honest list of what a dishonest publisher can still get away with, and
what `record-verify` does about each one. If an attack isn't listed here,
that's a gap in this document, not evidence it doesn't exist — please open
an issue.

Severity key: **caught** (the toolkit flags it), **partial** (flagged under
some conditions), **blind** (the toolkit cannot see this at all).

## Publish fabricated numbers — **blind**

Nothing stops a publisher from inventing an equity curve from nothing and
running it through `record-publish` like it was real. This is the central
limit described in `CLAIMS.md`. No append-only mechanism, no third-party
timestamp, no schema validation touches this, because none of them look at
where the numbers came from — only at what happens to them after.

## Incubate privately, backfill at launch — **partial**

Run an account privately, wait for a good stretch, then publish its whole
history in one commit and call it "day 60." `record-verify`'s incubation
check (C6b) computes exactly this split: how many published days were first
witnessed *after* they occurred (i.e. published incrementally, before the
outcome was public) versus how many arrived already-elapsed in a single
backfilling commit. It is reported, not hidden, and not judged — a genesis
backfill is completely normal for a launch. What it is *not* is proof the
backfilled days are real; only the witnessed portion carries the
"committed before the outcome was known" property at all.

## Run many accounts, publish the survivor — **blind**

Trade ten accounts in private; publish only the one that worked; quietly
retire the other nine. This toolkit only ever sees the repo you point it at.
It has no way to know nine siblings exist, and no mechanism could establish
their absence. This is survivorship bias, and it is outside what any
publish-side tool can address — it would need attestation of *the trading
activity itself*, not just the published record.

## Trade one account, publish numbers from another — **blind**

Same shape as the above: the toolkit verifies that a *file* wasn't altered
after publication. It has no way to bind that file to a specific exchange
account, because v0.1 ships no exchange integration at all (see
`docs/adopt.md`). This is exactly the gap attestation is meant to close.

## Silently edit a past day's numbers — **caught**

The headline check. `record-verify`'s append check (C2) walks every revision
of the record file and asserts that every previously-published value is
still present, byte-for-byte within tolerance, in every later revision. An
edited past close, a quietly corrected drawdown, a vanished bad day — all of
these change a number that was already public, and C2 fails on exactly that.
This is the one attack the "append-only" claim is actually built to catch,
and it's the reason the mechanism exists at all.

## Force-push / rewrite git history — **caught, with caveats**

Rewriting history to make an edited past look native requires either a
force-push (visible in the hosting platform's push-event log, which
`record-verify` cross-checks — C5) or discarding the previously-observed
commits entirely (which orphans them; C5 checks that every commit the
toolkit has ever seen is still an ancestor of HEAD). The caveat: this relies
on the platform's push log, which has a retention window (GitHub's events
API caps at roughly 90 days / 300 events). `record-verify` keeps its own
append-only **witness cache** on every machine it runs on, specifically to
outlive that window — but a rewrite that happens before *anyone* has ever
run the verifier against the repo, and before the platform's own log ages
out, leaves no evidence anywhere. Run the verifier early and often; that is
also why the tool is free and takes ten seconds.

## Backdate commits — **not relied upon, see below**

`GIT_COMMITTER_DATE` and `GIT_AUTHOR_DATE` are ordinary environment
variables. Anyone can set a commit's claimed date to anything, including a
date in the past, with a single git command — the fixture builder in this
repo's own test suite does exactly this, deliberately, to generate test
cases. Because of this, **`record-verify` never treats a git commit date as
evidence of anything** — every report labels git timestamps `self-asserted
(forgeable)` in their own column, separate from corroborated evidence, and
no positive claim in any report rests on one. Positive timestamp claims cite
only the hosting platform's own server-side push log or third-party web
archive snapshots — see `SPEC.md` §6 and the C5/C6 checks.

## Serve a different file than the one committed — **caught, when `--url` is given**

A publisher could commit an honest record but serve a doctored one over
HTTP, so a casual visitor sees something a `git clone` would not. `SPEC.md`
requires the served file to be byte-identical to the committed blob for
exactly this reason; when `--url` is supplied, C6 compares the SHA-256 of
what's live against what's committed and against archived snapshots. Without
`--url`, this class of attack is out of scope — the toolkit only ever
audited the repository.

## Delete the repository — **the disappearance is the signal**

There is no defense against a publisher deleting their own repo. But a
public record with a following that vanishes without explanation is itself
informative, and any web archive snapshots or witness-cache entries taken
before that point remain as evidence of what was published and when — they
just can't be updated further.

## Publish raw dollar equity instead of an indexed curve — **caught**

The schema (C1) requires the curve to be indexed to 100 at `since`, checked
as an explicit invariant, not inferred. A publisher who tries to publish
absolute capital figures produces a non-conforming record and the schema
check fails. This is enforcement of the *privacy* half of the claim, not the
integrity half — it exists so "record-kit format" cannot come to mean
"whatever the publisher felt like disclosing."

## Slip a symbol, venue, or amount into a free-text field — **partially caught**

The closed schema stops structured leaks (there is no field named `venue`
to fill in). But `basis.pnl`, `basis.scope`, and `basis.note` are prose, and
prose can carry a tell that no schema catches — this is not hypothetical:
Mochion's own `basis.pnl` field once read "realized + unrealized + funding
− commission," which discloses perpetual-futures exposure through word
choice alone, not through any forbidden field. C7 regex-scans these fields
for currency figures, ticker-like patterns, and a publisher-maintained
denylist, but a sufficiently oblique phrasing can still get through. This is
a genuinely hard problem — free text is unbounded — and the mitigation is
social as much as technical: `SPEC.md` §8 asks publishers to describe the
aggregate and the scope, and nothing about how it was assembled.

## The curve's shape is itself a fingerprint — **irreducible, not addressed**

No amount of sanitization changes the fact that an equity curve has a
*shape* — a sequence of daily returns that is, in principle, no less
identifying than a signature. Anyone who separately holds venue-side or
on-chain data for a candidate account can compare its actual daily returns
against a published curve and get a match or a non-match, entirely without
the schema, the venue name, or the account ID ever appearing anywhere.
This is not a bug this toolkit can fix; publishing a track record and
publishing its shape are the same act. It is named here, plainly, because
pretending otherwise would be exactly the kind of overclaim `CLAIMS.md`
exists to prevent.

## A fork strips the "self-reported" clause — **not prevented, made costly**

The MIT license permits anyone to vendor `<verified-tape>`, delete the third
clause of the status string, and ship "N days, verified" to their own
users. Nothing in software can stop a fork from lying about what it does.
The mitigations available are: the clause is assembled from a single frozen
template in code rather than a configurable string (raising the cost of
stripping it above "change one config value"), `CLAIMS.md` states plainly
that doing so is a misuse of the toolkit, and the badge already refuses to
render a positive status without a fresh, passing `verify.json` — so a fork
that also wants to fake *that* has to fake the whole report, not just the
label.
