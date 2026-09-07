# Open-source EDA ecosystem plan

**Catalog date:** 2026-09-07  
**Purpose:** continuously discover, evaluate, and integrate useful open-source KiCad and EDA capabilities behind Logic2Board adapters

## Policy

“Use the available open-source ecosystem” means that Logic2Board maintains broad awareness and tests valuable integrations. It does not vendor every repository, make every tool a runtime dependency, or accept an engine's output without independent checks.

The catalog is refreshed before each major milestone. Discovery may be broad; integration is evidence-gated. Every adopted adapter must have a pinned upstream identity, recorded license, isolated invocation, product-neutral fixtures, structured failures, semantic comparisons, and native revalidation where applicable.

## Initial evaluation catalog

| Family | Project | Candidate use | Initial disposition |
|---|---|---|---|
| Native KiCad | [KiCad CLI](https://docs.kicad.org/master/en/cli/cli.html) | ERC/DRC, exports, jobsets and native validation | Core authority, capability-probed |
| Native KiCad | [KiCad IPC API](https://dev-docs.kicad.org/en/apis-and-binding/ipc-api/) and [official Python bindings](https://docs.kicad.org/kicad-python-main/) | Live application inspection and later bounded operations | Adopt behind versioned live adapter |
| KiCad workflow | [KiBot](https://github.com/INTI-CMNB/KiBot) | Repeatable checks, documentation and manufacturing workflows | Optional, evaluate after native evidence foundation |
| KiCad workflow | [KiAuto](https://github.com/INTI-CMNB/KiAuto) | UI automation for operations without stable CLI support | Experimental fallback only; fragile UI boundary |
| KiCad workflow | [KiKit](https://github.com/yaqwsx/KiKit) | Panelization, multi-board workflows and manufacturing exports | Optional M9 adapter; mutation and DRC gates required |
| KiCad workflow | [InteractiveHtmlBom](https://github.com/openscopeproject/InteractiveHtmlBom) | Local interactive assembly/BOM view | Optional read/export adapter |
| KiCad workflow | [KiDiff](https://github.com/INTI-CMNB/KiDiff) | Human-readable schematic/PCB change reports | Evaluate as supplemental review evidence |
| KiCad workflow | [PcbDraw](https://github.com/yaqwsx/PcbDraw) | Board rendering and visual documentation | Optional visual evidence adapter |
| Circuit generation | [SKiDL](https://github.com/devbisme/skidl) | Python circuit descriptions, ERC and netlist generation | Experimental M4 input; declared KiCad limits retained |
| Circuit generation | [atopile](https://github.com/atopile/atopile) | Declarative circuit modules and package workflows | Experimental M4 import/export boundary |
| Circuit generation | [tscircuit](https://github.com/tscircuit/tscircuit) | Circuit JSON, browser/Node generation, rendering and routing research | Experimental IR and engine adapters |
| Routing | [Freerouting](https://github.com/freerouting/freerouting) | DSN-to-SES autorouting through local CLI/API/MCP surfaces | First optional routing proof after M0 readiness gates |
| Routing | [Topola](https://topola.dev/) | Topological routing research and alternative router comparison | Research/benchmark adapter |
| Simulation | [ngspice](https://ngspice.sourceforge.io/) | SPICE analysis and KiCad-compatible simulation | Primary open simulation candidate |
| Simulation | [Xyce](https://xyce.sandia.gov/) | Independent SPICE-compatible backend and larger simulations | Optional cross-engine verification |
| Simulation | [Qucs-S](https://ra3xdh.github.io/) | Schematic-driven simulation frontend with multiple engines | Experimental interoperability study |
| Field solving | [openEMS](https://www.openems.de/) | Electromagnetic simulation for selected structures | Later specialist adapter; high evidence cost |
| Alternative PCB EDA | [LibrePCB](https://librepcb.org/) | Interchange research and independent design-model comparison | Reference/import research, not M0 dependency |
| Alternative PCB EDA | [Horizon EDA](https://horizon-eda.org/) | Parts-pool and end-to-end PCB workflow comparison | Reference/import research |
| Agent/EDA contract | [OpenADA](https://github.com/simra-tech/OpenADA) | Compare typed evidence, capability manifests and driver isolation | Reference architecture and interoperability study |

The list is a starting point, not a claim of completeness or compatibility. New projects enter through catalog pull requests or `l2b dev ecosystem discover`; promotion requires tests rather than popularity.

## Evaluation sequence

For each candidate:

1. record repository, release/commit, license, languages, dependencies, platform support and maintenance observation;
2. map inputs and outputs to the Logic2Board IR without forcing a lowest-common-denominator model;
3. enumerate every read, write, process, network and credential side effect;
4. create an optional adapter with explicit capability and timeout declarations;
5. run product-neutral fixtures and malformed/failure cases;
6. compare identity, hierarchy, connectivity, constraints and unknown data before and after interchange;
7. validate output with its native engine and KiCad where relevant;
8. publish evidence and known lossiness;
9. promote, keep experimental, quarantine or retire the adapter.

## Integration boundaries

- Core packages must not import optional engine packages.
- External executables are discovered; installation paths are not embedded.
- An adapter may emit a proposal or staged artifact without receiving authorization to replace a project source.
- Network APIs remain separate from local executable adapters and are disabled by default.
- MCP servers from other projects are clients or isolated backends, not privileged bypasses around Logic2Board policy.
- External IRs retain their native identifiers and unsupported fields alongside mapped L2B entities.
- Generated layouts, routes, simulations and manufacturing files are candidates until independently parsed and validated.
- License compatibility is recorded before code is linked, copied, redistributed or bundled. Process-level interoperability is preferred when it keeps ownership and update boundaries clear.

## Benchmark program

Adapters will be compared with small, synthetic designs covering:

- empty and incomplete projects;
- hierarchy, multi-unit parts, repeated pads, net ties and board-only components;
- differential pairs, buses, length constraints, planes, keepouts and mixed technologies;
- malformed and unsupported constructs;
- deterministic reruns and stable identifiers;
- timeout, crash, missing dependency and partial-output behavior;
- semantic round-trip preservation;
- native ERC/DRC, simulation or routing evidence appropriate to the operation.

Benchmarks report correctness and lossiness before speed. Results are version-specific and never generalized to untested releases.

## Update cadence

- Refresh discovered projects and upstream releases at each milestone boundary.
- Re-run adapter fixtures when an upstream version changes.
- Keep the last verified version available until the new version passes.
- Mark abandoned, compromised, incompatible or irreproducible integrations as quarantined or retired without breaking core inspection.
- Record useful algorithms and contracts learned from projects; do not copy code merely to avoid maintaining an adapter.

