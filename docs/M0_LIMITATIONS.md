# M0 consolidated limitation register

These limitations are release controls, not optional disclaimers. An absent
capability must not be inferred from a successful parser, CLI invocation, DRC
run, or synthetic transaction.

| Area | Evidence state | M0 limitation | Release consequence | Follow-up |
|---|---|---|---|---|
| Mutation surface | `provisional` | Only `move_footprint` through `kicad-pcb-20260206-move-footprint-v1` is enabled. | No other operation or revision may apply. | Add operation-specific fixtures only after M0. |
| Native KiCad versions | `unknown` for 6–9 | Native runtime evidence exists only for KiCad CLI 10.0.3. | Do not claim native compatibility for 6, 7, 8, or 9. | Acquire controlled runtimes and repeat the full fixture workflow. |
| Mutation maturity | `insufficient_evidence` | Staged native execution and hashes do not establish safe general writing. | Adapter remains provisional. | Expand semantic round-trip and native evidence before promotion. |
| Native DRC result | `provisional` | The tested move produced or retained three violations, including one unconnected item. | No DRC-clean or electrically closed claim. | Create a controlled routed fixture and define physical-connectivity acceptance. |
| Routed connectivity | `unknown` | Tracks, vias, zones, and copper do not move with the footprint. | Routed-connectivity preservation is unsupported. | Deferred routing-aware editing and verification. |
| General KiCad writing | `blocked` | The byte splice is not a serializer or arbitrary editor. | Never advertise general KiCad write compatibility. | Separate, revision-specific adapters with lossiness proof. |
| Windows links/junctions | `unknown` | Unelevated Windows returned `EPERM` while creating native symlink/junction fixtures. | Native filesystem evidence is absent even though path policy rejects links. | Run the same tests in a controlled Windows environment with link capability. |
| MCP transport | `verified` within M0 scope | The stdio server exposes exactly doctor, compatibility, inspect, maturity, validate, preview, apply, rollback, and evidence. | No tool outside the M0 surface is available. | Re-run spawned-server conformance tests on protocol dependency updates. |
| MCP authority and parity | `verified` within M0 scope | CLI and MCP share one command service; MCP roots and optional KiCad selection are fixed by the trusted host at startup. | Tool arguments cannot expand roots or process authority. | Preserve this boundary in later transports and model integrations. |
| File inspection | `provisional` | Readers implement documented subsets; hierarchy, buses, rules, padstacks, and several geometries remain incomplete. | Inspection output must retain unknown/unsupported states. | Add exact revision fixtures and native comparisons. |
| Schematic connectivity | `unknown` without native export | Direct file parsing does not resolve hierarchy, buses, labels, or power semantics. | No full connectivity claim from schematic text alone. | Use controlled native snapshots and hierarchy-aware reconciliation. |
| Effective rules and stackup | `unknown` | Project rule inheritance, net classes, stackup inheritance, zone fill, and profile constraints are not evaluated. | No fabrication-candidate claim. | Deferred rule/native project evaluation. |
| IPC | `unknown` | Discovery reports runtime probes or round-trip fixtures as required; neither live IPC path is delivered here. | No live IPC read/write compatibility claim. | Controlled IPC lifecycle and mutation fixtures. |
| Evidence lifecycle | `verified` within hash scope | Applied-output evidence becomes stale after rollback or any later source change. Runtime records contain local paths/IDs. | Evidence must stay local and be regenerated for the current output. | Add an explicit transport-level freshness query later. |
| Optional engines | `unknown` | No controlled KiBot or Freerouting proof is included; the external seam is advisory only. | No external-engine compatibility or readiness claim. | M5/M7/M9 adapter evaluations. |
| Manufacturing and safety | `blocked` | No manufacturing, DFM, certification, or electrical-safety evidence exists. | Never describe M0 as production-ready or fabrication-ready. | Deferred independently gated milestones and human review. |

## Deferred backlog

### M0 release control

The runnable MCP and nine-command shared-service gates are closed by spawned
server tests. Disposable clean-clone verification passes. An annotated M0 RC
tag is still conditional on the exact candidate commit passing both CI
platforms. This does not promote any provisional KiCad, maturity, routing,
manufacturing, or safety claim.

### Post-M0 status and later work

- M1 has three bounded provisional slices: local chat, the optional explicit
  OpenAI provider, and trusted interactive exact-ID approval UX. The remaining
  M1 citation/evidence-display and completion gates are not complete.
- M2: provenance- and units-aware electrical knowledge kernel.
- M3: local source ingestion, review, retrieval, and knowledge-pack tooling.
- M4: controlled schematic authoring and experimental generation adapters.
- M5: simulation; M6: placement; M7: routing; M8: sourcing; M9: manufacturing;
  M10: broader version/OS and alternative-EDA compatibility.
