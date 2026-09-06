# KiCad compatibility contract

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
