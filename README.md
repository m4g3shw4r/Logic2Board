# Logic2Board (L2B)

Logic2Board is a private, product-independent automation platform for KiCad engineering workflows.

The project will combine deterministic EDA operations, version-aware KiCad adapters, evidence-backed validation, and an AI-facing tool layer. The first delivery is governed by the one-week execution plan:

- [One-week execution plan](docs/ONE_WEEK_EXECUTION_PLAN_2026-09-06.md)

## Current status

Day 3 read-only design intelligence is implemented: versioned IR, native file readers, isolated native netlist exports, schematic/PCB reconciliation, inventory, maturity gates, and JSON CLI commands. The repository remains private and product-independent.

See [the Day 3 contract, usage, and limitations](docs/DAY3_DESIGN_INTELLIGENCE.md) and [local verification evidence](docs/evidence/DAY3_LOCAL_VERIFICATION_2026-09-07.md). Run `npm test`, `npm run check`, and `npm run verify:boundary` to verify the foundation.

## Core principles

- Detect capabilities instead of assuming a KiCad version.
- Preview every mutation and provide a recoverable transaction.
- Validate with the native KiCad installation whenever possible.
- Preserve unknown data and refuse unsafe lossy edits.
- Treat ERC, DRC, routing, manufacturing export, and safety review as distinct gates.
- Produce traceable evidence for every accepted operation.
- Keep product projects and confidential engineering inputs outside this repository.
- Never describe generated hardware as certified or manufacturing-ready without the required independent evidence.
