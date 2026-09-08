# M1 optional OpenAI provider (provisional)

This second bounded M1 slice added an optional remote adapter to the chat
foundation. The later local approval slice does not expand the adapter's
authority. This is not completion of M1 or a mutation feature. The local
deterministic mock remains the default and needs neither network access nor
credentials.

## Install and start

Use Node 20 or later and the committed lockfile:

```sh
npm ci --ignore-scripts
node apps/cli/bin/l2b.mjs chat --root <project-root> --mock
node apps/cli/bin/l2b.mjs chat --root <project-root> --provider openai --model <explicit-model-id>
```

The second command is the only explicit network opt-in. It warns before the
session starts. Set `OPENAI_API_KEY` in the process environment; do not put a
key in chat, arguments, project files, history, or logs. An OpenAI API account,
credentials, and billing may be separate from ChatGPT or Codex subscription
access. Check the applicable OpenAI account documentation before using a paid
model.

`openai@7.10.0` is the official maintained JavaScript SDK, pinned exactly,
Apache-2.0 licensed, and used only by `packages/model-providers/src/openai-provider.mjs`.
It calls the Responses API with `store:false`, bounded SDK timeout, no retries,
and no hosted tools. This package is optional at runtime but installed for the
adapter; mock mode, CI, MCP, M0, and mandatory tests make no network request.

## Remote data and authority boundary

The request contains only the current non-privileged conversation text, a small fixed
developer instruction, schemas for `doctor`, `compatibility`, `inspect`,
`maturity`, `validate`, and `preview`, and a compact redacted result from a
previous allowed tool call. It never uploads KiCad/project files, source
contents, session files, environment values, credentials, absolute paths, or
unrelated output. Relative paths are used where a path is necessary. Preview
results are additionally stripped of plan IDs, transaction IDs, recovery
references, authorization data, and absolute paths before a follow-up request.
Privileged local commands and natural-language authorization attempts are
intercepted locally and never become provider input.

The provider can suggest at most one tool at a time. Local code validates the
name, exact schema, argument types, canonical frozen root, and existing command
policy before execution. It has no route to add roots, select executables,
change provider settings, authorize writes, call services, or use hosted shell,
computer use, web/file search, code interpreter, or MCP. `preview` remains
source-byte-preserving. Apply, rollback, evidence mutation, shell, arbitrary
filesystem/process access, networking, routing, sourcing, manufacturing,
simulation, knowledge ingestion, and training are refused.

Each turn allows at most three model/tool iterations, one proposal at a time;
duplicates, malformed replies, cancellation, timeout, and exhaustion stop
safely. Tool status is rendered separately and remains authoritative even when
provider prose says otherwise. Provider prose is never evidence; citations are
only derived from actual local tool inputs/results.

## Sessions, failures, and cost

Runtime-only atomic JSONL records retain the provider ID, exact model ID,
validated proposal, local status/results, citations, and bounded token usage
when supplied. They never contain API keys, headers, raw requests, hidden
reasoning, source contents, or unnecessary response internals. Session root,
provider, and model provenance are frozen; malformed, wrong-project, linked,
or tampered records are rejected.

Structured failures include missing key, authentication, timeout/cancellation,
rate limit, unavailable model, malformed or empty response, and network/server
failure. There are no automatic retries for local actions. A real API request
is not part of verification; fake transport coverage is `exercised` while live
usage is `not_exercised` unless separately authorized.
