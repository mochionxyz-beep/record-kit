# Roadmap

**Short version: v0.1 is the shape of the thing. record-kit is maintained,
not actively developed, and attestation is not coming.**

This file exists because "what's next" deserves an honest answer rather than
a wish list, and because the reasoning below took real research to reach —
it shouldn't have to be rediscovered by anyone (including a future
maintainer) wondering why the obvious next features aren't being built.

## The ceiling, stated plainly

record-kit can prove a record was **published incrementally and never
altered afterward**. It can never prove the numbers are **real**. That isn't
a v0.1 limitation waiting on engineering effort — it is the ceiling of this
entire approach, and it is permanent. `CLAIMS.md` says so, and everything
below follows from it.

The natural response is "so add attestation" — cryptographic proof that the
data came from a real exchange (zkTLS, TLSNotary, exchange-signed
statements). That was on this roadmap. Researching it moved it off, for a
reason worth writing down:

> **zkTLS relocates trust; it does not remove it.** Per TLSNotary's own
> analysis: selective disclosure and the integrity of revealed data are
> cryptographic, but *"the one thing an outsider has to take on trust [is]
> that the witness was honest."* An attestation is publicly checkable, yet
> *"that check only means something if you trust the notary that made the
> attestation."* The M-of-N notary schemes that would minimize that trust
> are *"not yet practical."*

So the best achievable outcome is not "the numbers are proven," but "you now
trust a notary instead of the publisher." That is a genuine improvement —
and it is emphatically not what "verified" would imply to a reader. Two
further constraints make it worse in practice: the notary must be present
**during the TLS session**, so attestation cannot be retrofitted onto an
existing record; and it would have to live in the collector, on the far side
of the exchange boundary this project deliberately does not cross
(`docs/adopt.md`).

**If attestation is ever built here, "verified" stays banned.** It would earn
a third status — *attested* — sitting between "self-reported" and a word this
toolkit will not use.

## What that means for the project

record-kit is not an easy product to adopt, and it is honest to say so: it
asks for a public git repo, a daily cron, a collector you write yourself,
and Node — and hands back a claim deliberately weaker-sounding than a
competitor's screenshot captioned "verified." For most people that is a bad
trade. The audience it genuinely serves — someone honest, technical, who
needs to prove a record to skeptics and prefers precision to marketing — is
a narrow one.

That's fine. It was built as a working reference implementation and a
demonstration that the append-only approach can be specified, implemented,
and audited honestly. It does that, and it does it against real production
data — including finding real bugs in the record it was built from, and in
itself.

## Maintained, not developed

Actively kept working:

- **Correctness bugs** — especially anything where the tool's output could
  mislead. Fixed promptly.
- **`<verified-tape>`** — a live site depends on it.
- **Node compatibility** — CI runs the suite on Node 20 and 22.
- **Doc/code drift** — every documented command must actually run. Three
  separate gaps of this kind have already been found and closed; the
  standard is *never publish a command that hasn't been executed*.

Reconsidered if the situation changes: someone actually adopts it and hits a
real limitation; a funder appears who wants the attestation research done
properly; or the trust landscape shifts (a practical M-of-N notary, or
exchanges signing statements natively — that last one would change
everything and is worth watching).

## Not planned

Each of these was considered and deliberately dropped:

| | Why not |
|---|---|
| **OpenTimestamps anchoring** | Designed in full and technically sound — write-once `.pending.ots`/`.bitcoin.ots` sidesteps the "a proof that mutates vs. an append-only checker" tension elegantly. Dropped because by its own honest accounting it's *decorative* for a record already densely archived and inside the platform's retention window. Its real value is year-2+ and the archive-disappears scenario. Revisit then, not now. |
| **Attestation / zkTLS** | See the ceiling above. |
| **npm publish** | `git clone` works; publishing adds a release process and an implicit support promise. |
| **Hosted verifier or badge service** | Would make this toolkit a trusted third party — the exact thing it argues against. |
| **Exchange integrations** | The collector boundary is a deliberate design choice, not a missing feature (`docs/adopt.md`). Reference snippets live in `examples/collectors/`. |
| **Python port** | The conformance vectors in `spec/vectors/` exist precisely so someone else can write one without coordinating. |
| **Multi-account / trade-level schemas** | Publishing trade-level detail is what `record.v1` exists to avoid. |

## Contributing

Issues are open. A bug report showing the tool produced a misleading result
is the most valuable thing you can file — that's the one class of problem
that undermines the whole premise. Please read `CLAIMS.md` first so we're
arguing about the same claim.
