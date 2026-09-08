# M1 local-chat foundation (provisional)

This is the first bounded M1 slice, not a complete M1 milestone or a
production chatbot. `l2b chat --root <project-root> --mock` supplies a local,
read-only terminal REPL over existing Logic2Board application services.

## Authority and provider boundary

The terminal canonicalizes one explicit, real, non-link project root at startup
and freezes it for the session. A provider receives only user conversation text
and returns a versioned structured intent or structured proposal. It has no
filesystem, process, network, root-granting, executable-selection, or direct
application-service authority. Provider output is untrusted: the chat service
uses a fixed allowlist, strict argument schemas, canonical path containment,
and the existing command-service and capability policies before execution.

The deterministic `deterministic-local-mock-v1` provider is the only provider
in this slice. It is for offline CI and demonstrations; its text is not
engineering evidence.

```text
conversation -> untrusted provider proposal -> validate/root confinement
             -> shared command service -> structured result + citations
```

Allowed tools are `doctor`, `compatibility`, `inspect`, `maturity`, `validate`,
and `preview`. Chat never exposes apply, rollback, evidence mutation, arbitrary
files, shell/process execution, networking, routing, sourcing, manufacturing,
simulation, document ingestion, knowledge packs, or model training. Requests
for those capabilities receive an `unsupported` or `review_required` result;
the normal non-chat CLI/MCP authority path remains required.

## Use

Use only a synthetic path in examples:

```sh
node apps/cli/bin/l2b.mjs chat --root fixtures/kicad/v10 --mock
node apps/cli/bin/l2b.mjs chat --root fixtures/kicad/v10 --mock --input "inspect demo.kicad_pcb"
node apps/cli/bin/l2b.mjs chat --root fixtures/kicad/v10 --mock --json --input "validate demo.kicad_pcb"
```

The banner states the authority limit. `help`, `status`, `exit`, and EOF are
handled locally. Terminal output separates conversation, proposed action, tool
result, evidence/citation, and limitation/refusal. Preview can create its
existing runtime plan only; it does not alter a project source.

## Session and citation records

Records use `l2b-chat-session-v1` JSON Lines beneath
`<authorized-root>/.l2b/sessions/`, which is ignored by Git. They contain a
session ID, timestamps, root identity hash, user input, provider proposal,
invoked tool, structured result, and citations. They never intentionally store
environment values, credentials, raw executable paths, chain of thought, or
unneeded source text. Each complete append is written through a temporary file
and atomic replacement. A failed write reports an error without changing a
project source.

Session records are rejected when malformed, linked outside runtime storage,
wrong-project, or contract-invalid. Deletion is local: exit the chat process
and remove the specific `.l2b/sessions/<session-id>.jsonl` file, or the
project's ignored `.l2b/sessions` directory after confirming it contains only
disposable runtime history.

Tool citations are derived only from actual tool output: relative source path,
available source SHA-256, tool name, adapter identity where available, and
`current_tool_result` freshness. Conversational/provider output has no citation.

Native mutation maturity remains `insufficient_evidence`; the sole enabled
adapter is still provisional `kicad-pcb-20260206-move-footprint-v1`. This chat
slice makes no engineering-correctness, electrical-safety, certification,
manufacturing-readiness, routed-connectivity, general-write, or KiCad 6–9
native-runtime claim.
