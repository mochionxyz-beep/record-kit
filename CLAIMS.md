# What this proves — and what it does not

Read this before `SPEC.md`, before the code, before you trust a badge this
toolkit produced. It is the most important page in this repository.

## The numbers are self-reported

They come from the publisher's own systems. Nothing in this toolkit checks
them against an exchange, a broker, a custodian, or a bank. A publisher who
wants to publish fiction can publish fiction — every day, on time, forever —
and every check in `record-verify` will pass.

If you take away one sentence from this document, take that one.

## What passing checks establish

When `record-verify` reports a clean pass, these four things are true:

1. **Append-only.** Every figure published on a given day is still present,
   unchanged, in today's file. Nothing was quietly edited after the fact.
2. **Unbroken.** There is a published entry for every calendar day in the
   record's range. No day was skipped, and no bad day is missing.
3. **Witnessed.** Independent third parties — the hosting platform's push
   log, public web archives — observed specific file contents at specific
   times, and those observations match what the history says was published
   then.
4. **Bounded.** The published file contains only the fields the schema
   permits. It cannot contain a position, a size, a symbol, a venue, or a
   dollar amount, because the schema has nowhere to put one.

## What it does not establish

- that the numbers are real, or that any account, capital, or trade behind
  them exists;
- that the publisher traded the account these numbers describe;
- that this is the publisher's only account, or their first attempt — a
  trader can run ten accounts in private and publish only the winner, and
  this toolkit has no way to see the other nine;
- that the days published before the record went public ever happened as
  described — a backfilled history is disclosed by the tooling (see
  `THREAT-MODEL.md`, "incubate and backfill"), not authenticated;
- who the publisher is.

## Why this matters more than it sounds

An append-only record is not proof. But it is **costly to fake in a way a
screenshot is not**. To fabricate one convincingly, a publisher would have to
commit to every number *before* they knew the outcome, every single day,
never able to go back and quietly fix a day that aged badly. That is a real,
defensible gap between this and a screenshot — it is just not the same thing
as verification, and this toolkit will not call it that.

## Words this toolkit will not use, about any record, ever

**verified · audited · certified · guaranteed · proof of funds · proven ·
trustless**

If you see one of these words applied to a record's *authenticity* anywhere
in this toolkit's own output, that is a bug — file it.

("Verify" survives as a *verb describing the mechanical act of checking* —
the command is `record-verify`, and a human can "verify the history wasn't
rewritten." The banned usage is the *adjective applied to the record's
truth*: "a verified track record." The difference is deliberate and load-
bearing — see the frozen status string below.)

## The status line, and nothing stronger

Every report, badge, and component this toolkit produces renders exactly:

> `N days unbroken · never rewritten · self-reported`

The third clause is not optional and not small print. Any tool, badge, or
page that renders the first two without the third is misusing this toolkit.
`record-verify`'s badge formatter enforces this in code, not by convention —
see `verify/report/badge.mjs`.

## Where attestation would go

Cryptographic attestation of the *source* data — exchange-signed statements,
zkTLS proofs of an API response, read-only key attestation — is the missing
half. It would close the actual gap named above: it is the difference
between "this file wasn't edited after publication" and "these numbers came
from a real exchange account." It is on the roadmap. It is not in v0.1, and
until it exists, no one should describe a record published this way as
verified.

## If you build on this toolkit

You inherit this document's obligations along with the code. Specifically:
don't call a record "verified" in your own product copy because
`record-verify` passed on it. Say what actually passed — append-only,
unbroken, witnessed, bounded — and say plainly that the numbers are
self-reported. That precision is not a limitation of the tool. It is the
product.
