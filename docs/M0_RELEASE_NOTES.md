# M0 release audit notes

## Status

**No M0 release candidate is published and no tag is created.** The audited
snapshot is a private pre-release foundation whose M0 decision is blocked by
the missing runnable MCP entry point and incomplete nine-command transport
parity.

The workspace package remains version `0.1.0`. The repository had no prior tag
convention; if every M0 gate later passes, `m0-rc.1` is the proposed clear
annotated tag. That name is documented only and must not be created for this
blocked audit.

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
- A transport-neutral MCP mutation seam sharing the CLI transaction services.
- Lockfile-based, lifecycle-script-disabled installation and Windows/Linux CI.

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
