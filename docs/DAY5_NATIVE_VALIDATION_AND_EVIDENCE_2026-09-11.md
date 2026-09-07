# Day 5 native validation and evidence

Day 5 adds a product-neutral evidence manifest for the existing bounded `move_footprint` transaction. It does not add a new write operation, broaden the adapter, or claim routing, electrical closure, fabrication readiness, or general KiCad write support.

## Evidence contract

`l2b evidence <transaction-id> --root <project-root>` emits a runtime-only `l2b.evidence-manifest.v1` record after an applied transaction. It is accepted only while the current source still hashes to the transaction's committed output hash. The manifest records:

- pre-change source and committed-output SHA-256 values;
- emission time, native tool version, and invoked command when native validation ran;
- native DRC summary findings and explicit empty waivers;
- semantic diff, structural/reopen/native validation outcomes, and rollback reference;
- an explicit `insufficient_evidence` readiness result and limitation statement.

Evidence output is stored below the transaction workspace (`.l2b/evidence`) and ignored by Git. It can contain local runtime identifiers, so neither it nor plans, backups, staged files, or native reports are versioned. `verifyEvidenceFreshness` returns `stale` when the current committed output no longer matches the manifest. A manifest does not invent an unavailable native result.

## Native and optional-tool boundary

The existing KiCad capability probe still gates native ERC/DRC/export commands. Day 4's staged PCB DRC remains a disposable-copy validation; the Day 3 native netlist export remains isolated from a source snapshot. Tool discovery alone is not native validation.

`integrations/external-engine` is one optional, advisory-only seam. An engine descriptor must name its version and license and declare controlled input readiness. Missing engines return `not_available`; an engine failure is isolated and cannot turn a core transaction into a success or a readiness claim. No KiBot or Freerouting proof is included because their local version, license, and controlled ready input were not established.

atopile, SKiDL, and tscircuit remain documented experimental M4 candidates only. They add no Day 5 core dependency, input path, generation capability, or compatibility claim.

## Current compatibility conclusion

The only mutation remains `kicad-pcb-20260206-move-footprint-v1`. The prior synthetic KiCad 10.0.3 staged run retained its three DRC violations, including one unconnected item after moving R1. Its native execution proves command invocation on that staged fixture only. Native-verified write maturity remains `insufficient_evidence`; the adapter is provisional, and no routed-connectivity-preserving or general KiCad write compatibility is established.
