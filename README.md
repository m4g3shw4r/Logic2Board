# Logic2Board (L2B)

Logic2Board is a private, product-independent automation platform for KiCad engineering workflows.

The project will combine deterministic EDA operations, version-aware KiCad adapters, evidence-backed validation, and an AI-facing tool layer. The first delivery is governed by the one-week execution plan:

- [One-week execution plan](docs/ONE_WEEK_EXECUTION_PLAN_2026-09-06.md)

## Current status

Planning baseline. The repository is private and contains no Calton or Voltsense project files.

## Core principles

- Detect capabilities instead of assuming a KiCad version.
- Preview every mutation and provide a recoverable transaction.
- Validate with the native KiCad installation whenever possible.
- Preserve unknown data and refuse unsafe lossy edits.
- Treat ERC, DRC, routing, manufacturing export, and safety review as distinct gates.
- Produce traceable evidence for every accepted operation.
- Keep product projects and confidential engineering inputs outside this repository.
- Never describe generated hardware as certified or manufacturing-ready without the required independent evidence.
