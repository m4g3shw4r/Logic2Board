# Local KiCad 10.0.3 capability probe

Date: 2026-09-07  
Platform: Windows  
Observed CLI version: `10.0.3`

The local KiCad CLI completed the three direct subcommand probes that Logic2Board uses for its read-only foundation:

- `sch erc --help`
- `pcb drc --help`
- `sch export --help`

`l2b doctor --kicad-cli <local-kicad-cli>` reported generation 10 as `primary`, with `inspect`, `validate`, `export`, and `ipc_read` declared. IPC read remains subject to a runtime probe. IPC write and every mutation remain preview-only until native round-trip fixtures and contract tests exist.

The machine-specific executable path is deliberately excluded from tracked evidence. A developer can reproduce this report with `npm run doctor -- --kicad-cli <path-to-kicad-cli>`.
