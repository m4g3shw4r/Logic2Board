# M0 runnable MCP blocker closure

**Host verification date:** 2026-09-08

**Required starting commit:** `9efb45b1c88d1fb6de548fbc72f67d46e7228ef7`

**Scope:** M0 only; no M1 work

## Result

The runnable-server blocker is closed in the candidate worktree. The entry
point `apps/mcp-server/bin/l2b-mcp.mjs` runs as a real stdio process and exposes
exactly these tools, in this order:

1. `doctor`
2. `compatibility`
3. `inspect`
4. `maturity`
5. `validate`
6. `preview`
7. `apply`
8. `rollback`
9. `evidence`

The CLI parser and MCP transport both invoke
`packages/core/src/command-service.mjs`. Engineering, transaction, evidence,
compatibility, adapter, and maturity logic remains below that shared service.
The MCP entry point owns only startup configuration, JSON-compatible schemas,
protocol lifecycle/framing, and result/error translation.

## Authority boundary

Every allowed project root is supplied with `--allowed-root` by the trusted
process host before MCP initialization. Roots are canonicalized and verified as
real directories once at startup, frozen in server context, and revalidated at
service boundaries. Read and mutation paths must canonicalize inside those
roots. The nine tool schemas contain neither `root` nor `allowedRoots`; strict
schema validation rejects attempts to supply either. An MCP client therefore
cannot add a root, select a process, read environment state, or obtain general
file or shell access.

Preview remains source-non-mutating. Apply accepts only the exact immutable plan
ID, rollback accepts only the exact transaction ID, and evidence remains bound
to the committed output hash. The spawned workflow proves evidence is fresh
after apply and stale after rollback.

## Protocol and dependency record

| Component | Version | Source | License | Maintenance boundary |
|---|---:|---|---|---|
| Official MCP TypeScript server SDK | 2.0.0 | https://github.com/modelcontextprotocol/typescript-sdk | MIT | Initialization, capabilities, tool dispatch, validation, serialization, and stdio lifecycle |
| MCP core schema package | 2.0.0 | https://github.com/modelcontextprotocol/typescript-sdk | MIT | JSON-RPC/MCP message schemas and protocol-version support |
| Zod | 4.5.4 | https://github.com/colinhacks/zod | MIT | Tool input schema definition and argument validation only |

The server uses the SDK's stable 2026-07-28-capable `serveStdio` entry and keeps
2025-06-18 compatibility enabled. The spawned suite explicitly completes the
2025-06-18 `initialize` then `notifications/initialized` lifecycle. A narrow
stdio wrapper uses the SDK message parser and serializer to return JSON-RPC
`Parse error` or `Invalid Request` responses where the upstream reader would
otherwise discard malformed lines. No legacy MCP implementation was copied or
imported.

## Verified behavior

The actual entry point is spawned by the test suite. Composite integration
tests verify:

- exact nine-tool `tools/list` output and every advertised input schema;
- `tools/call` for all nine tools and shared-service result structure;
- preview zero source writes;
- complete preview, apply, evidence, rollback, and post-rollback stale-evidence flow;
- immutable plan and transaction authorization inherited from transaction tests;
- read and mutation path confinement to host roots;
- rejection of `root` and `allowedRoots` tool arguments;
- structured unsupported, fail, parse, invalid-request, invalid-argument, and unknown-tool behavior without a server crash;
- protocol-only stdout and clean EOF exit;
- optional KiCad behavior, with no external engine mandatory in CI.

Local blocker-closure totals are 38 syntax-checked JavaScript modules and 68
tests passed, 0 failed, 0 skipped. Product-boundary verification passes. The
only observed native KiCad runtime remains 10.0.3; all prior compatibility and
non-readiness limitations remain unchanged.

A disposable clone of the committed candidate passed `npm ci --ignore-scripts`,
the 38-module syntax check, all 68 tests, product-boundary verification, and
native `doctor`, then passed guarded cleanup.

## Release decision

No mandatory M0 implementation gate remains blocked. The exact candidate must
still pass the Windows/Ubuntu CI matrix before the documented annotated
`m0-rc.1` tag may be created. That RC tag, if created, is evidence of the
bounded M0 foundation only and is not a production, fabrication, certification,
routed-connectivity, or general KiCad-write claim.
