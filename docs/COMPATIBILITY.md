# KiCad compatibility contract

Day 3 adds a separate [file-adapter contract and limitation register](DAY3_DESIGN_INTELLIGENCE.md). File revision selection is independent of installed KiCad generation. The original fixture carries generation 8 serialization even though it was exercised with KiCad 10. The CLI keeps its existing discovery behavior.

The read-only `inspect`, `maturity`, and `validate` commands report explicit partial/unknown states. Native flat-schematic netlist exports use isolated copies and runtime capability discovery. The local 10.0.3 probe is recorded in [Day 3 evidence](evidence/DAY3_LOCAL_VERIFICATION_2026-09-07.md).

Day 4 enables only `move_footprint` through `kicad-pcb-20260206-move-footprint-v1`. It is provisionally supported against the small synthetic PCB fixture by byte-preserving splice, staged parser validation, reopening through the same file adapter, identity/logical-net/unknown-data comparison, final-hash verification, and rollback. It is disabled for all other KiCad format revisions and is not a general file-write claim. When a discovered CLI has PCB DRC support, `l2b apply` runs it on the disposable staged copy and records the exact native command and summary; CLI discovery alone is never treated as validation.

The 2026-09-08 KiCad 10.0.3 fixture follow-up is recorded in [Day 4 native verification](DAY4_NATIVE_VERIFICATION_2026-09-08.md). Native execution is verified only as a staged DRC invocation: KiCad reopened and checked the staged board, but the tested position move produced an unconnected-item finding. The mutation is therefore not promoted to native-verified write support. Native DRC execution is not a claim that arbitrary footprint movement preserves routed connectivity.

Day 5 adds [hash-bound runtime evidence manifests](DAY5_NATIVE_VALIDATION_AND_EVIDENCE_2026-09-11.md), not a compatibility promotion. A manifest records native command/version/findings when available and becomes stale if the committed output hash changes. It remains `insufficient_evidence` for readiness and does not make an adapter verified.

Logic2Board detects the KiCad executable and capabilities at runtime. A user may set `L2B_KICAD_CLI` to select an installation explicitly; `KICAD_CLI_PATH` remains a compatibility alias. No fixed local installation path is embedded in the platform.

For a contained native run, point `KICAD_CONFIG_HOME` and
`KICAD_DOCUMENTS_HOME` at disposable directories outside the KiCad
installation. Logic2Board does not create or modify the selected installation.

## Commands

```sh
node apps/cli/bin/l2b.mjs doctor
node apps/cli/bin/l2b.mjs doctor --kicad-cli /path/to/kicad-cli
node apps/cli/bin/l2b.mjs compatibility
node apps/cli/bin/l2b.mjs evidence <transaction-id> --root <project-root>
```

Mutation commands must only target a deliberately created project root. The
repository's complete example copies the synthetic fixture into a unique
temporary directory; see [the clean-room sequence](M0_CLEAN_ROOM_REHEARSAL.md).
Do not paste an existing project or product file into the example.

`doctor` reports the selected executable, exact parsed version, declared generation policy, observed CLI capabilities, failed discovery attempts, and diagnostics.

## Status vocabulary

- **primary:** M0’s first complete test target.
- **secondary:** Expected to support the same read path; mutations remain operation-by-operation.
- **provisional:** Read and native validation are evaluated, but no write claim exists until fixture proof.
- **experimental:** Inspection/import research only.
- **unsupported:** No operation is enabled.

KiCad 10 is the primary roadmap role, 9 is secondary, 8 and 7 are provisional roles, and 6 is experimental. These roles are not evidence states. Historical releases outside this matrix are unsupported in M0.

## Exact M0 compatibility and evidence table

| KiCad generation | Roadmap role | Explicit synthetic file revisions | Native runtime evidence | Mutation evidence |
|---|---|---|---|---|
| 10 | primary | PCB 20260206; schematic 20260306; provisional subset readers | `verified` for discovery/capability probes, isolated netlist export, and staged DRC on **10.0.3 only** | `provisional`; only `kicad-pcb-20260206-move-footprint-v1`; maturity `insufficient_evidence` |
| 9 | secondary | PCB 20241229; schematic 20250114; provisional subset readers | `unknown`; no native runtime observed | `unsupported`; no mutation adapter |
| 8 | provisional | PCB 20240108; schematic 20231120; provisional subset readers | `unknown`; no native runtime observed | `unsupported`; no mutation adapter |
| 7 | provisional | PCB 20221018; schematic 20230121; provisional subset readers | `unknown`; no native runtime observed | `unsupported`; no mutation adapter |
| 6 | experimental | PCB 20211014; schematic 20211123; provisional subset readers | `unknown`; no native runtime observed | `unsupported`; no mutation adapter |
| Other | unsupported | none | `unknown` | `unsupported` |

Exported s-expression netlist revisions D and E have provisional synthetic
reader evidence independent of an installed KiCad generation. Only an E export
from KiCad 10.0.3 has native runtime evidence.

Version detection does not authorize mutation. Any write needs an explicit preview, a verified adapter, a round-trip fixture, native reopen/validation, evidence, and rollback.

## Day 6 adversarial status

The Day 6 portable suite verifies refusal/preservation behavior for malformed and truncated sources, unknown-data retention within the one bounded splice, Unicode/spaced paths, read-only files, final-boundary concurrent modification, link/transaction-storage alias attempts, native-process error handling, cleanup-failure precedence, and CLI/MCP service parity. These are synthetic or platform-specific verification results, not additional native KiCad-version evidence. See [the Day 6 report](DAY6_CROSS_VERSION_ADVERSARIAL_VERIFICATION_2026-09-12.md).
