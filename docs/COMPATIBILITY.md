# KiCad compatibility contract

Day 3 adds a separate [file-adapter contract and limitation register](DAY3_DESIGN_INTELLIGENCE.md). File revision selection is independent of installed KiCad generation. The original fixture carries generation 8 serialization even though it was exercised with KiCad 10. The CLI keeps its existing discovery behavior.

The read-only `inspect`, `maturity`, and `validate` commands report explicit partial/unknown states. Native flat-schematic netlist exports use isolated copies and runtime capability discovery. The local 10.0.3 probe is recorded in [Day 3 evidence](evidence/DAY3_LOCAL_VERIFICATION_2026-09-07.md).

Day 4 enables only `move_footprint` through `kicad-pcb-20260206-move-footprint-v1`. It is verified against the small synthetic PCB fixture by byte-preserving splice, staged parser validation, reopening through the same file adapter, identity/connectivity/unknown-data comparison, final-hash verification, and rollback. It is disabled for all other KiCad format revisions and is not a general file-write claim. Native KiCad validation remains optional and is recorded as insufficient evidence when no discovered executable is available.

Logic2Board detects the KiCad executable and capabilities at runtime. A user may set `L2B_KICAD_CLI` to select an installation explicitly; `KICAD_CLI_PATH` remains a compatibility alias. No fixed local installation path is embedded in the platform.

## Commands

```sh
node apps/cli/bin/l2b.mjs doctor
node apps/cli/bin/l2b.mjs doctor --kicad-cli /path/to/kicad-cli
node apps/cli/bin/l2b.mjs compatibility
```

`doctor` reports the selected executable, exact parsed version, declared generation policy, observed CLI capabilities, failed discovery attempts, and diagnostics.

## Status vocabulary

- **primary:** M0’s first complete test target.
- **secondary:** Expected to support the same read path; mutations remain operation-by-operation.
- **provisional:** Read and native validation are evaluated, but no write claim exists until fixture proof.
- **experimental:** Inspection/import research only.
- **unsupported:** No operation is enabled.

KiCad 10 is primary, 9 is secondary, 8 and 7 are provisional, and 6 is experimental. Historical releases outside this matrix are unsupported in M0.

Version detection does not authorize mutation. Any write needs an explicit preview, a verified adapter, a round-trip fixture, native reopen/validation, evidence, and rollback.
