# M0 release audit notes

## Status

The final mandatory M0 implementation blocker is closed: a runnable stdio MCP
server exposes the exact nine-command surface through the same application
service as the CLI. The candidate remains a private pre-release foundation,
not a production or fabrication release.

The workspace package remains version `0.1.0`. The repository had no prior tag
convention, so `m0-rc.1` is the documented annotated release-candidate tag. It
may be created only after Windows/Ubuntu CI pass for the exact commit;
disposable clean-clone verification already passes. The tag does not imply
production readiness.

## Included, within stated scope

- Runtime KiCad discovery and exact version/capability reporting.
- Provisional, bounded inspection for explicit KiCad PCB, schematic, and
  exported-netlist format revisions.
- Product-neutral normalized design model, reconciliation, structural checks,
  and conservative maturity reporting.
- One provisional footprint-position splice for PCB revision `20260206`.
- Immutable preview authorization, root/path policy, staged validation, atomic
  replacement, backup, evidence, stale-output detection, and rollback.
- CLI contracts for doctor, compatibility, inspect, maturity, validate,
  preview, apply, evidence, and rollback.
- A runnable MCP stdio server with explicit schemas for exactly nine M0 tools.
- One shared CLI/MCP application service and a host-owned canonical-root boundary.
- Lockfile-based, lifecycle-script-disabled installation and Windows/Linux CI.

## MCP protocol dependency

- `@modelcontextprotocol/server` 2.0.0 and its `@modelcontextprotocol/core`
  2.0.0 dependency, from the official TypeScript SDK repository, MIT license.
- Zod 4.5.4, MIT license, used only to define and enforce tool input schemas.
- The SDK owns MCP lifecycle, dispatch, message validation, and serialization.
  Logic2Board owns tool schemas, host authority, application results, and the
  narrow malformed-line response wrapper. Updates require the full spawned
  server, parity, boundary, and clean-clone suites.

## Observed evidence

- Native KiCad CLI: 10.0.3 only.
- Native schematic snapshot export: successful on the synthetic flat fixture.
- Native staged PCB DRC: executed successfully and reported three violations,
  including one unconnected item.
- Mutation readiness: `insufficient_evidence`.
- Windows symlink/junction creation: unverified because the unelevated sandbox
  returned `EPERM`.

## Explicit non-claims

This snapshot is not production-ready, fabrication-ready, electrically
certified, DRC-clean, routed-connectivity-preserving, or generally compatible
with KiCad writing. It does not contain native KiCad 6–9 runtime evidence. It
does not provide schematic authoring, placement, routing, simulation, sourcing,
manufacturing generation, or an M1 chatbot.

See the [audit](DAY7_M0_RELEASE_AUDIT_2026-09-13.md), [limitation register](M0_LIMITATIONS.md),
and [clean-room record](M0_CLEAN_ROOM_REHEARSAL.md).
