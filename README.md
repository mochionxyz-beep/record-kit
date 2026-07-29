# record-kit

Publish a trading track record that cannot be retroactively altered — without
disclosing positions, sizes, symbols, venue, or identity. Verify anyone else's.

**Credible without being naked.**

This is not a "verified track record" tool. It cannot tell you whether a
number is real. What it can tell you — and prove, independently of the
publisher — is whether a published record has been **quietly changed since
it was published**. That is a smaller claim than "verified," and it is the
one this toolkit actually backs.

**Read [`CLAIMS.md`](CLAIMS.md) before anything else.** It states exactly
what a passing check does and does not establish. `SPEC.md` is the normative
schema and protocol. `THREAT-MODEL.md` lists the ways to lie to this toolkit
and what it does about each one — mostly, nothing.

## The three pieces

- **`record-verify`** — audits any public record repo, adversarially. Works
  on records you didn't publish; requires nothing from the publisher.
  ```
  npx record-verify github.com/owner/repo --url https://example.com/data/public.json
  ```
- **`record-publish`** — turns a plain `(timestamp, equity, flow)` file into a
  spec-conformant record and commits it.
  ```
  npx record-publish equity.csv --out data/public.json --lag-days 1 --push
  ```
- **`<verified-tape>`** — a zero-dependency web component that renders the
  curve plus its integrity status. Vendor the one file; no build step, no CDN.
  ```html
  <script type="module" src="verified-tape.js"></script>
  <verified-tape src="/data/public.json" verify-src="/data/verify.json"></verified-tape>
  ```

## Non-goals (v0.1)

No exchange integration — see `docs/adopt.md` for the collector pattern
(you own the collector and the key; this toolkit never sees either). No
attestation of the underlying numbers (that's `zkTLS` / exchange-signed
data — real, unsolved, on the roadmap, not here). No hosted service.

## Status line, verbatim

> `N days unbroken · never rewritten · self-reported`

Never "verified." See `CLAIMS.md` for why that word is banned from every
report this toolkit produces.

## License

MIT. See `LICENSE`.
