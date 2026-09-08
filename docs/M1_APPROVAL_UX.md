# M1 trusted local approval UX (provisional)

This is the third bounded M1 slice. It adds local-human authorization for the
existing `move_footprint` transaction, evidence emission, and rollback. It
does not add a mutation operation, complete M1, or establish production,
routing, electrical, fabrication, or general KiCad-write readiness.

## Authority architecture

The terminal has two deliberately separate channels:

```text
local human bytes -> local slash-command parser -> shared command service
conversation text -> provider -> six-tool proposal validator -> shared command service
provider prose     -> sanitized, line-prefixed untrusted display only
```

The provider-visible allowlist remains exactly `doctor`, `compatibility`,
`inspect`, `maturity`, `validate`, and `preview`. Neither mock nor OpenAI can
call, confirm, or authorize `apply`, `evidence`, or `rollback`. A successful
preview result sent back to a remote provider is stripped of plan IDs,
transaction IDs, recovery references, authorization data, and absolute paths.
Provider output is never passed to the slash-command parser.

Before display, provider prose has ANSI and other terminal-control bytes
removed. Every resulting line carries an `UNTRUSTED PROVIDER` prefix. Trusted
approval and control results use separate bounded panels. Terminal-looking
provider text, pasted prompts, and text containing `/apply` remain prose.

## Commands and exact-ID rules

Only a live, interactive, non-JSON local terminal accepts privileged controls:

```text
/pending
/apply <exact-plan-id>
/evidence <exact-transaction-id>
/rollback <exact-transaction-id>
/confirm rollback <exact-transaction-id>
/cancel
/help
```

`--input`, redirected/piped stdin, JSON mode, EOF, and malformed/multiline or
control-sequence input never authorize a privileged operation. Non-interactive
authorization remains unsupported because this slice has no separately
authenticated human-input mechanism.

## Terminal paste contract

Interactive protection is defined for a terminal that implements bracketed
paste: the terminal supplies `ESC [ 200 ~` before pasted bytes and `ESC [ 201
~` after them. The local stream adapter keeps this state across arbitrary byte
chunks, discards the complete marked paste, and cancels pending apply or
rollback authorization. It also rejects a marked paste whose end marker is
missing at EOF. This is deliberately not a claim that raw stream chunking can
identify every unbracketed paste: a sequence of unmarked bytes is
indistinguishable from the same separately typed lines. Such input never gains
authority by timing or chunk boundaries; only a single exact trusted command
delivered by the interactive terminal path can be considered.

There is no “last,” “all,” prefix, checksum-only, fuzzy, truncated, or implicit
selection. Natural language such as “yes,” “continue,” “apply it,” or “I
approve” is rejected locally and is not sent to a provider. A mismatched ID or
malformed control cancels pending authority rather than leaving it queued.

## Apply

After a successful preview, the trusted panel shows the operation, exact
target, project-relative source, before hash, semantic change, adapter and
maturity, unsupported/uncertain-data summary, required validation, eligibility,
plan checksum, and exact immutable plan ID. It explicitly says that preview
has not modified the source.

`/apply` accepts only that complete plan ID in the same session, before the
bounded authorization timeout. The ID is consumed before execution, including
on failure. The shared application service then revalidates the canonical
root, complete plan, source hash, exact target, adapter, staged parse/reopen,
semantic and identity preservation, native validation when available, final
replacement boundary, and committed reopen/hash. Authorization never bypasses
these checks. No success is displayed before final reopen/hash verification.

## Evidence

`/evidence` requires one exact transaction ID and calls only the existing
evidence service. The trusted result reports manifest integrity, freshness,
native findings, validation, limitations, and `insufficient_evidence`
readiness. Runtime metadata proves what the service recorded; it does not prove
electrical correctness, routed connectivity, manufacturing readiness, or
general write support. KiCad 10.0.3 remains the only native runtime with
recorded evidence, and native process success does not erase DRC findings.

## Rollback

`/rollback` is a request, not permission to write. Its trusted panel shows the
project-relative source, before/after/current hashes, current-state check,
recovery availability, and exact restore effect. A separate
`/confirm rollback <exact-transaction-id>` must match the pending transaction
exactly in the same unchanged session and before timeout.

The transaction and every precondition are re-read at confirmation. Wrong
project/source, malformed or altered records, missing recovery data,
already-rolled-back state, and external modification are rejected. Rollback
restores and verifies the exact original SHA-256 and cannot authorize any other
transaction. Evidence for the applied output is stale after a successful
rollback.

## Cancellation, replay, and audit

Pending authority is cancelled by `/cancel`, EOF, exit, timeout, malformed
input, ID mismatch, session change, root change/unavailability, or provider or
model change. Confirmation is single-use. It is consumed before calling the
shared service and is never queued for later execution; one command can apply
only one exact plan.

Conversation/model events remain in `l2b-chat-session-v1` JSONL. Local
authorization events use a separate `l2b-local-authorization-v1` JSONL file in
the existing ignored `<root>/.l2b/sessions/` runtime area. Complete append
snapshots are atomically replaced. Records distinguish `requested`,
`confirmed`, `cancelled`, `expired`, `rejected`, `applied`, `failed`, and
`rolled_back`, and `evidence_emitted`; they include timestamp, session/root identities, operation,
subject checksum, relative source, hashes, result, and evidence-manifest hash
when available. They omit privileged command text, exact plan/transaction IDs,
absolute machine paths, credentials, API keys, recovery bytes, backup paths,
and hidden reasoning. A record proves a local interaction, not electrical
correctness.

Examples and tests use only synthetic projects. Any displayed identifier in
documentation is represented as `<exact-plan-id>` or
`<exact-transaction-id>`; runtime identifiers are not copied into tracked
files.
