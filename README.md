# Logic2Board (L2B)

Logic2Board is a private, product-independent automation platform for KiCad engineering workflows.

The project will combine deterministic EDA operations, version-aware KiCad adapters, evidence-backed validation, and an AI-facing tool layer. The first delivery is governed by the one-week execution plan:

- [One-week execution plan](docs/ONE_WEEK_EXECUTION_PLAN_2026-09-06.md)

## Current status

Day 5 adds hash-bound, runtime evidence manifests for the Day 4 transaction slice. They record source/output hashes, tool and command provenance, native findings, waivers, semantic diff, and rollback reference; they detect stale committed outputs and remain `insufficient_evidence` for readiness. An optional external-engine seam is advisory-only and harmless when absent. Day 3 design intelligence remains read-only.

The only enabled mutation is provisional `move_footprint` support for synthetic KiCad PCB revision `20260206`; it is not a claim of general KiCad writing support or routed-connectivity preservation. Every mutation requires an explicit `--root`, preview, and the exact returned plan ID.

See [the Day 3 contract, usage, and limitations](docs/DAY3_DESIGN_INTELLIGENCE.md), [local Day 3 evidence](docs/evidence/DAY3_LOCAL_VERIFICATION_2026-09-07.md), and the [Day 4 native follow-up](docs/DAY4_NATIVE_VERIFICATION_2026-09-08.md). Run `npm test`, `npm run check`, and `npm run verify:boundary` to verify the foundation.

The long-term product is a [local terminal engineering chatbot with a Developer Knowledge Studio](docs/PRODUCT_ROADMAP_2026-09-07.md). Users provide exact local book or transcript files; Logic2Board builds reviewed, versioned knowledge packs without fetching source material. A [living open-source EDA ecosystem plan](docs/OPEN_SOURCE_EDA_ECOSYSTEM_2026-09-07.md) governs optional KiCad, automation, generation, simulation, routing, rendering, and interchange adapters.

## Core principles

- Detect capabilities instead of assuming a KiCad version.
- Preview every mutation and provide a recoverable transaction.
- Validate with the native KiCad installation whenever possible.
- Preserve unknown data and refuse unsafe lossy edits.
- Treat ERC, DRC, routing, manufacturing export, and safety review as distinct gates.
- Produce traceable evidence for every accepted operation.
- Keep product projects and confidential engineering inputs outside this repository.
- Never describe generated hardware as certified or manufacturing-ready without the required independent evidence.
