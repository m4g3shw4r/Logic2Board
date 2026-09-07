# Day 3 read-only design intelligence

Base: `00af115f19c3eabaad0df74b7f805d970510e71c`. Implemented without copying legacy application code. The migration ledger's quarantined MCP and sourcing packages remain excluded.

## Entry points

Node 20 or newer; no runtime dependencies are required.

```sh
npm install --package-lock=false --ignore-scripts
node apps/cli/bin/l2b.mjs inspect fixtures/kicad/synthetic/pair.net
node apps/cli/bin/l2b.mjs maturity fixtures/kicad/v10/outline-only-board.kicad_pcb
node apps/cli/bin/l2b.mjs validate fixtures/kicad/synthetic/pair.net
npm run doctor
npm run compatibility
```

The package exposes the `l2b` executable through its `bin` field. JSON is the default for all three new commands; `--json` is also accepted. The npm aliases `inspect`, `maturity`, and `validate` accept paths after `--`.

File input selects the same-stem companion only. A PCB prefers its schematic over a netlist; explicitly selecting a `.net` file selects that exported snapshot and its PCB. Directory input requires one same-stem design and refuses multiple projects or competing schematic/netlist sources. No recursive guessing or child-sheet traversal occurs. A `.kicad_pro` selects same-stem sources and records project settings provenance; effective project rules are unsupported.

Inspect and maturity exit 0 when inspection completes, even when the reported design is blocked. They exit 2 for unreadable, malformed, ambiguous, or unsupported inputs. Validate exits 1 for demonstrated structural/parity failures and 2 for errors or insufficient evidence. Day 3 validate does not return a full-validation pass: ERC, DRC, placement review, and effective rule evaluation remain unrun. Doctor and compatibility retain their previous contracts.

## Architecture and ownership

| Module | Responsibility / supported entry point |
|---|---|
| `project-model/src/model.mjs` | Product-neutral IR factories, maturity vocabulary, evidence freshness |
| `project-model/src/model.d.ts` | Typed public data contract |
| `schemas/ir-v1.schema.json` | Serializable IR 1.0.0 contract |
| `project-model/src/validate.mjs` | Schema, identity, finite-value and provenance validation |
| `kicad-file-adapter/src/read.mjs` | Bounded public-format inspection; no source writes |
| `kicad-file-adapter/src/registry.mjs` | Exact file revision selection and read-only adapter declarations |
| `kicad-cli-adapter/src/netlist.mjs` | Capability-probed netlist export from isolated copies |
| `core/src/service.mjs` | Shared load/analyze/command services for CLI and future transports |
| `core/src/reconcile.mjs` | Identity, pin/pad, and semantic net parity |
| `core/src/inspect-board.mjs` | Inventory, outline and placement observations |
| `core/src/structural.mjs` | Layer, duplicate identity, and basic geometry findings |
| `core/src/maturity.mjs` | Design progress and separately blocked readiness gates |

These modules are maintained under the repository's existing CODEOWNERS. There is no MCP server in the starting repository; adding its transport remains a documented integration task. Application services are reusable without spawning a CLI.

## IR semantics

Lengths are millimetres; angles are degrees. Each observed field has `value`, `state`, and `provenance`. Null is unavailable; an empty collection is an observed empty inventory within the adapter's stated scope. Counts cover recognized constructs and must be read alongside the unknown-data inventory.

Source records include SHA-256 of original bytes, exact file revision, adapter identity, generator metadata, and validation path. File revision is not an installed KiCad version. Native tool version is null unless actually observed. IDs use native UUID/timestamp where present, with source-offset fallback; fallback identity changes when source layout changes. Pin IDs include their owning symbol.

Provenance spans are decoded UTF-16 character offsets, end exclusive, referring to the text consumed by the adapter. They are not byte offsets. Unknown constructs retain their raw source slice and location. This is inspection retention, not a round-trip editing guarantee. Original files are never rewritten.

The evidence states are:

| State | Meaning |
|---|---|
| verified | Directly observed fact or successful deterministic comparison within stated scope |
| provisional | Partial evidence, such as a standalone export without its original schematic hash |
| unknown | Missing evidence or unsupported semantics |
| conflicting | Observations disagree or identity is ambiguous |
| stale | A source hash changed or evidence references an unavailable prior source |
| blocked | A malformed input or unmet mandatory gate prevents the operation/claim |

Evidence freshness requires matching source hashes and complete coverage of the supplied sources. It does not use modification timestamps.

These states are separate from the six planned design stages. Day 3 can report provisional observed progress through schematic, import, placement and routing stages. It cannot establish electrical closure or fabrication candidacy. Stored coordinates, including the origin, never prove placement completion. The manufacturing gate remains blocked. Zero ERC/DRC evidence cannot advance an empty board.

## Native readers and connectivity

The tokenizer is non-evaluating and bounded to 16 MB, 128 nesting levels and 500,000 nodes. File reads use read-only handles and regular-file checks; source hashes are checked again after the operation. Malformed UTF-8, truncated lists, invalid numbers, unsupported escapes and unknown revisions produce explicit failures or findings.

Public schematic files provide embedded symbol identity and unit pins. Direct file reading does not attempt to reconstruct buses, labels, power semantics or hierarchy. The CLI optionally probes the discovered KiCad executable for `sch export netlist` and `kicadsexpr`. It copies a supported flat schematic and its project settings to a private temporary directory, preserves the basename, and passes only that temporary input to KiCad. Export output is size-bounded, parsed, hash-bound to the source snapshot, and cleaned up. A source change makes the combined report stale.

Unresolved symbol definitions, multiple instance contexts, hierarchy, and text variables prevent snapshot export. Native absence, unsupported help, timeout/nonzero exit and malformed output leave connectivity unknown. Existing standalone D/E s-expression netlists are also supported, but their freshness against an external schematic is provisional. Pins omitted from a netlist remain unknown, rather than being assumed disconnected.

Reconciliation uses exact references, library footprint identifiers, values, pin/pad numbers and net names. Source-local net codes are not compared across files. Coherent multi-unit symbols may share a reference; duplicate units or differing identities are conflicts. Repeated physical pad numbers are legal and every copy is checked. Explicit board-only footprints and excluded schematic symbols are honored.

## Adapter coverage

All file adapters remain provisional for their supported subset. Synthetic tests do not prove full generation support.

| Kind | Explicit accepted revisions | Evidence |
|---|---|---|
| PCB | 20211014, 20221018, 20240108, 20241229 | Synthetic code/name net parsing |
| PCB | 20260206 | Synthetic name-only net parsing, outline and inventory |
| Schematic | 20211123, 20230121, 20231120, 20250114, 20260306 | Explicit selection; generic embedded-symbol subset |
| Native netlist | D, E | Synthetic identity/connectivity tests; local KiCad 10.0.3 E export |
| Other revisions, legacy schemas, foreign inputs | None | Explicitly unsupported |

KiCad 10 stopped serializing internal PCB net codes. Its adapter collects the exact net names serialized on items. Earlier adapters resolve code/name declarations and report contradictions. No date ranges, application versions, machine paths or format revisions are guessed.

## Outline and remaining limitations

Exact endpoint joins, straight line contours, unrounded rectangles and a single nonzero circle are supported. Open endpoints, duplicate edges, zero-length edges, branches, overlaps and self intersections are rejected where determinable. More than 2,000 straight edges, arcs, polygons, rounded/unknown shape parameters, mixed circles, and footprint-local edge transforms yield unknown validity. No snapping tolerance is invented.

Remaining Day 3 limitations:

- Hierarchical native snapshot export and instance-specific annotation are not resolved.
- Variant, jumper, stacked-pin, library-inheritance and complex padstack semantics are retained or reported unsupported; no full electrical interpretation is claimed.
- Effective rules, net classes, stackup inheritance, zone fill correctness, board containment, placement completion and routing completeness are not verified.
- ERC/DRC execution and complete native evidence ingestion belong to the later validation stage.
- Source checks detect observed changes; this is not a filesystem locking/transaction system.
- Temporary exports may use the installed native toolchain's environment. Text variables are refused; broader context-dependent interpretation remains provisional.
- Node 20 CI checks Windows and Linux. Only the local KiCad 10.0.3 netlist path has native execution evidence; no native 6/7/8/9 compatibility claim is made.
- The MCP transport is not delivered in this CLI-focused change.

## Verification

```sh
npm run check
npm test
npm run verify:boundary
# Optional; requires a discovered CLI or L2B_KICAD_CLI:
node scripts/probe-native-read.mjs
```

Tests include zero population with/without an outline, all evidence states, synthetic parity conflicts, adapter selection, malformed inputs, parser limits, unknown constructs, source hashes, Unicode/spaced/read-only paths, temporary export cleanup, native failure injection, stale-source detection, and CLI behavior.

## Public format references

Implementation is newly authored under this repository's license. Upstream source was consulted for format facts, not copied as implementation.

- [KiCad public PCB format](https://dev-docs.kicad.org/en/file-formats/sexpr-pcb/)
- [KiCad public schematic format](https://dev-docs.kicad.org/en/file-formats/sexpr-schematic/)
- [Common s-expression definitions](https://dev-docs.kicad.org/en/file-formats/sexpr-intro/)
- [KiCad 10 PCB format revision history](https://gitlab.com/kicad/code/kicad/-/blob/10.0/pcbnew/pcb_io/kicad_sexpr/pcb_io_kicad_sexpr.h)
- [KiCad 10 schematic revision history](https://gitlab.com/kicad/code/kicad/-/blob/10.0/eeschema/sch_file_versions.h)
- [KiCad 10 net serialization](https://gitlab.com/kicad/code/kicad/-/blob/10.0/pcbnew/pcb_io/kicad_sexpr/pcb_io_kicad_sexpr.cpp)
