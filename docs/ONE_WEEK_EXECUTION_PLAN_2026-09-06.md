# Logic2Board: One-Week Foundation and Vertical-Slice Plan

**Plan date:** 2026-09-06  
**Execution window:** 2026-09-07 through 2026-09-13  
**Deadline:** 2026-09-13, 23:59 Asia/Calcutta  
**Repository:** `m4g3shw4r/Logic2Board`  
**Visibility:** Private  
**Milestone:** `M0 — Universal KiCad Foundation`

> **Product-direction addendum (2026-09-07):** M0 remains unchanged. The intended product is a local terminal engineering chatbot with a Developer Knowledge Studio, user-supplied book/transcript ingestion, versioned electrical knowledge packs, optional model training, and a broad evidence-gated open-source EDA adapter program. See [the product and knowledge roadmap](PRODUCT_ROADMAP_2026-09-07.md) and [the open-source EDA ecosystem plan](OPEN_SOURCE_EDA_ECOSYSTEM_2026-09-07.md).

## 1. Deadline outcome

At the deadline, Logic2Board (L2B) must provide one reproducible, product-independent, end-to-end workflow:

1. Discover the installed KiCad release and interfaces.
2. Inspect a real generic KiCad project without changing it.
3. Build a normalized project model.
4. Classify schematic and PCB maturity independently of ERC/DRC.
5. Preview one bounded edit.
6. Apply it transactionally with a recoverable backup.
7. Reopen and validate the result with the native KiCad toolchain.
8. Emit evidence containing inputs, versions, changes, findings, and hashes.
9. Expose the same workflow through a CLI and an MCP interface for Astra and other agents.

This week establishes the trustworthy foundation for later schematic generation, placement, routing, simulation, sourcing, and manufacturing automation. It does not claim production-grade autonomous PCB design, safe mutation of every historical KiCad file, electrical safety certification, or manufacturing readiness in seven days.

## 2. What “universal KiCad” means

Universal support will be capability-driven. L2B will detect the KiCad executable, semantic version, platform, CLI commands, IPC availability, and file-format generation; select a declared adapter; expose only demonstrated capabilities; preserve unknown data where round-trip editing is supported; and refuse edits that may be lossy.

Every result records the exact KiCad build, adapter, capabilities, and validation path. “Unknown,” “untested,” and “unsupported” remain distinct states.

| KiCad generation | M0 target | Mutation policy |
|---|---|---|
| 10.x | Primary complete vertical-slice target: CLI, official IPC/Python bindings where available, and file inspection | Bounded mutation after preview, transaction, reopen, and native validation |
| 9.x | Secondary IPC/CLI and fixture target | Same policy, limited to proven operations |
| 8.x | CLI and file inspection | Mutation disabled unless the exact round trip is proven |
| 7.x | CLI and file inspection | Read-only by default; supported native checks/exports may run |
| 6.x | Legacy import/inspection experiment | No M0 mutation claim |
| 5.x and older | Future migration adapters | Unsupported in M0; never silently rewritten |

The architecture is intended to extend across KiCad generations. The compatibility matrix will contain only tested claims.

## 3. Previous work we will carry forward

The earlier private L2B baseline at commit `c3c849c` contained:

- a KiCad-oriented MCP with 43 registered tools;
- a component-sourcing MCP with 14 registered tools;
- electrical calculations and design-intent logic;
- PCB zone, via-stitching, differential-routing, simulation, manufacturing, and visual-check tooling;
- generic templates and tests;
- an electrical truth database containing formulas, safety rows, derating rules, and PCB rules.

This is material to audit and migrate, not an unquestioned dependency. A module moves into Logic2Board only after ownership, license, dependencies, entry point, tests, and product neutrality are verified.

Previous audits exposed requirements that M0 must enforce:

- An outline-only PCB with zero footprints, tracks, vias, and zones returned zero DRC findings.
- Manufacturing artifacts could be generated from a placeholder board.
- Documentation and source artifacts made contradictory readiness claims.
- Some tools were called read-only while exposing guarded write paths.
- Test cleanup could mask an earlier failure by forcing success.
- Generic rules contained project-oriented defaults and incomplete provenance.
- Absolute paths, old scopes, stale entry points, and product fixture names could leak into the platform.
- ERC did not detect schematic readability problems.
- Static component matches were not live procurement evidence.

## 4. Repository and information boundary

Logic2Board is an independent tool. It must not contain Calton or Voltsense schematics, PCBs, requirements, calculations, review history, manufacturing evidence, presentations, field information, private identifiers disguised as examples, machine-specific paths, credentials, copied proprietary standards tables, or unlicensed third-party material.

It may contain synthetic product-neutral fixtures, public engineering formulas with provenance, adapter code, public upstream links, generic schemas, and generic examples. CI will scan for boundary violations.

## 5. Technical architecture

```text
User / local terminal chat / Astra / MCP client
                    |
              CLI + chat + MCP
          |
 Workflow orchestrator
          |
Policy + transactions + evidence
          |
 Canonical L2B project model
          |
   Capability registry
    /       |       \
 IPC      CLI     File adapters
    \       |       /
     Native KiCad project
          |
 Optional open-source EDA adapters and
 versioned electrical knowledge packs
```

Proposed structure:

```text
Logic2Board/
├── apps/
│   ├── cli/
│   └── mcp-server/
├── packages/
│   ├── core/
│   ├── project-model/
│   ├── compatibility/
│   ├── kicad-cli-adapter/
│   ├── kicad-ipc-adapter/
│   ├── kicad-file-adapter/
│   ├── verification/
│   ├── transactions/
│   ├── evidence/
│   ├── electrical-truth/
│   ├── knowledge-model/
│   └── model-providers/
├── integrations/
│   ├── freerouting/
│   ├── kibot/
│   ├── simulation/
│   └── experimental/
├── knowledge-packs/
│   └── releasable-manifests/
├── schemas/
├── fixtures/kicad/
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── roundtrip/
│   └── adversarial/
├── docs/
└── scripts/
```

The migration may initially use fewer packages if splitting existing code creates artificial boundaries. Every retained package must have one supported entry point, a clear owner, and a documented contract.

### Canonical project model

The versioned, typed L2B intermediate representation must cover:

- project/file identity and source locations;
- schematic hierarchy, symbols, references, pins, nets, labels, and sheet relationships;
- footprints, pads, board outline, stackup, net classes, tracks, vias, zones, keepouts, and mechanical objects;
- stable IDs plus unknown/adapter-specific data that must survive round trips;
- requirements, constraints, evidence references, and provenance;
- maturity metrics and structured findings.

Adapters translate to and from the model. Workflow logic must not scatter KiCad-version conditionals through the application.

### Adapter declarations

Each adapter declares supported semantic versions and formats, OS constraints, read/write/check/export capabilities, known lossy operations, required bindings, fixture coverage, and a status of `verified`, `provisional`, `experimental`, or `unsupported`.

## 6. Existing EDA foundations

| Foundation | M0 decision |
|---|---|
| [KiCad IPC API](https://dev-docs.kicad.org/en/apis-and-binding/ipc-api/) and [official Python bindings](https://docs.kicad.org/kicad-python-main/) | Adopt behind the live-KiCad adapter |
| KiCad CLI | Use as the native version-specific check/export authority |
| [KiBot](https://github.com/INTI-CMNB/KiBot) | Evaluate behind an optional adapter; do not make core mandatory |
| [Freerouting](https://github.com/freerouting/freerouting) | Keep as an optional routing backend after readiness gates |
| [atopile](https://github.com/atopile/atopile) | Study and prototype only at an experimental import boundary |
| [SKiDL](https://github.com/devbisme/skidl) | Consider as an experimental circuit-generation input |
| [tscircuit](https://github.com/tscircuit/tscircuit) | Study its IR, browser, and routing approach; defer dependency decision |
| Existing KiCad MCP servers | Compare contracts/tests; do not blindly vendor or rely on text-only mutation |

This table is the M0 shortlist. The long-term program continuously catalogs KiCad workflow tools, circuit generators, routers, simulators, field solvers, renderers, alternative EDA systems, and agent/EDA contracts. “Available” means discover and assess broadly; only fixture-backed, isolated, and independently validated operations are promoted. See [the ecosystem plan](OPEN_SOURCE_EDA_ECOSYSTEM_2026-09-07.md).

For every adoption, record the exact upstream version, license, URL, integration method, failure behavior, and maintenance risk.

## 7. Astra’s role

Astra will act as developer and workflow orchestrator. It may inspect code, implement adapters/tests, convert user intent into a structured proposal, call inspection/preview/validation tools, explain discrepancies, and iterate on failed non-destructive checks.

Astra may not independently assert that hardware is safe, standards-compliant, certified, manufacturable, or production-ready; that zero ERC/DRC means completeness; that a matched component is suitable; or that a write succeeded before reopen and post-change validation.

All mutating operations follow:

```text
intent
 -> resolve exact targets
 -> validate preconditions
 -> preview + semantic diff
 -> explicit apply authorization
 -> stage in transaction workspace
 -> syntax + round-trip + native validation
 -> atomic replace
 -> evidence + rollback reference
```

Structured outcomes are `pass`, `fail`, `insufficient_evidence`, `review_required`, `unsupported`, and `error`.

## 8. Maturity and release gates

L2B will report the highest proven state:

1. `schematic_only`
2. `footprints_imported`
3. `placement_in_progress`
4. `routing_in_progress`
5. `electrically_closed`
6. `fabrication_candidate`

Observations include schematic references/nets, PCB footprints/pads, symbol-footprint-net parity, closed outline, stackup/layers, outside-board items, track/via/zone counts, native unconnected items, ERC/DRC findings and waivers, evidence freshness, and profile-specific constraints.

Zero DRC alone never advances maturity. Manufacturing export is blocked for an empty/placeholder board, missing parity, open connections, invalid outline, unresolved required checks, stale evidence, or required human-review findings.

Every electrical rule exposes its deterministic method, typed inputs, units, outputs, applicability, tolerance treatment, source/revision, verification state, and confidence. No generic rule returns a blanket standards-compliance conclusion.

## 9. M0 command and MCP surface

The CLI and MCP must call the same application services:

- `l2b doctor`: detect platform, KiCad installations, versions, interfaces, and capabilities.
- `l2b inspect <project>`: produce a normalized inventory.
- `l2b maturity <project>`: classify state and explain unmet gates.
- `l2b validate <project>`: run applicable structural, parity, native, and evidence checks.
- `l2b preview <operation>`: resolve targets and emit diffs without writing.
- `l2b apply <plan-id>`: apply an unchanged plan through a transaction.
- `l2b rollback <transaction-id>`: recover the preceding state.
- `l2b evidence <transaction-id>`: emit machine and human reports.
- `l2b compatibility`: display evidence-derived version support.

## 10. Seven-day schedule

### Day 1 — 2026-09-07: Repository truth and controlled migration

- Set repository rules, ownership, security, contribution, license, and commit conventions.
- Fetch the earlier L2B baseline at `c3c849c` into an isolated audit workspace.
- Inventory files, dependencies, entry points, generated content, secrets patterns, licenses, and product references.
- Classify modules as migrate, rewrite, quarantine, reference-only, or discard.
- Preserve authorship/history where practical.
- Create the monorepo skeleton and one authoritative install/build/test path.
- Add secret, product-boundary, lockfile, and dependency-directory checks.

Exit: migration ledger committed; no product artifacts; one clean Windows install; CI boots and fails honestly.

### Day 2 — 2026-09-08: Compatibility kernel

- Implement executable discovery without fixed paths.
- Parse versions and discover CLI/IPC capabilities.
- Define adapter contracts and registry.
- Implement KiCad 10 and 9 descriptors; add provisional 8/7/6 descriptors.
- Create legally clean, generic fixtures.
- Implement `doctor` and `compatibility`.
- Record exact executable/build/adapter details.

Exit: missing/single/multiple-install tests pass; versions are never guessed; unsupported operations are structured; reports derive from evidence.

### Day 3 — 2026-09-09: Inspection and maturity

- Implement the minimum useful L2B model.
- Migrate safe parsers and native-result readers.
- Reconcile schematic symbols/references/nets with PCB footprints/pads/nets.
- Inspect outline, placement, tracks, vias, zones, layers, and stale evidence.
- Implement all six maturity states and fixtures.
- Add the outline-only, zero-population regression fixture.

Exit: `doctor`, `inspect`, `maturity`, and read-only `validate` work via CLI/MCP; zero DRC cannot misclassify an empty PCB.

### Day 4 — 2026-09-10: Transaction-safe mutation

- Create immutable plans containing source hashes.
- Enforce allowed roots, canonical paths, traversal, symlink, and junction defenses.
- Default all writes to preview.
- Stage changes outside source files and emit semantic/text diffs.
- Preserve unknown data and validate structure.
- Reopen with adapter/native KiCad and atomically replace only after success.
- Produce rollback metadata and test interruption/failure.
- Correct inherited read-only annotations.

M0 allows one low-risk, version-proven operation, such as moving a generic footprint or changing a non-identity field. Safety, isolation, routing, and bulk schematic changes remain outside this vertical slice.

Exit: preview writes nothing; stale plans are rejected; failure leaves the project byte-identical; success reopens and rolls back; CLI/MCP share one transaction service.

### Day 5 — 2026-09-11: Native validation and evidence

- Integrate native ERC/DRC/export commands behind declared capabilities.
- Emit manifests with source/output hashes, time, tool versions, invoked commands, findings, waivers, diff, and rollback reference.
- Create one optional external-engine seam.
- Run a KiBot or Freerouting proof only if version, license, and input readiness are controlled.
- Document atopile, SKiDL, and tscircuit experiments without core dependency.
- Make optional-tool absence harmless to the core workflow.

Exit: evidence reproduces what produced the result; stale outputs are detected; optional failures are isolated; demo output cannot imply production readiness.

### Day 6 — 2026-09-12: Cross-version and adversarial verification

- Exercise every locally/CI-available KiCad version.
- Validate Windows first, then Linux CI where installation is reliable.
- Test malformed/truncated/unknown data, spaces/Unicode paths, read-only files, concurrent changes, traversal, links/junctions, missing executables, timeouts, and non-zero native exits.
- Prove test cleanup preserves the first failure.
- Verify CLI/MCP parity.
- Run secret, dependency, license, and product scans.
- Rehearse installation from a fresh clone.

Exit: compatibility claims are observed; mandatory suites pass; failure preserves sources and evidence; limitations are versioned.

### Day 7 — 2026-09-13: Release candidate and audit

- Freeze M0 scope at the start of the day.
- Run the clean-room vertical slice from a fresh clone.
- Audit each claim against evidence.
- Review setup, examples, environment variables, and recovery docs.
- Write M0 release notes and the limitation register.
- Tag only the tested commit.
- Keep the repository private.
- Open follow-up issues for deferred authoring, placement, routing, simulation, sourcing, and manufacturing work.

Exit: end-to-end demo passes on KiCad 10; KiCad 9 is verified or explicitly provisional; repository has no product data, secret, fixed machine path, or unexplained legacy scope; milestone report links the exact commit, CI, compatibility matrix, evidence, and rollback demo.

## 11. Verification strategy

Unit tests cover version/capability selection, model validation, maturity, path policy, plan invalidation, evidence, formulas, and units.

Integration tests cover KiCad discovery, native commands, IPC lifecycle, CLI/MCP parity, and optional-tool isolation.

Every allowed round trip must load a fixture, normalize it, preview, stage, reopen, compare identity/hierarchy/connectivity/unknown data, run native checks, and rollback to the original hashes.

Adversarial tests cover malicious paths, stale plans, interrupted writes, invalid generated files, native crashes/timeouts, concurrent changes, empty/partial boards, false compliance based on names, and masked test exits.

Fixtures are small, synthetic, product-neutral, and paired with reviewed semantic truth.

## 12. Definition of done

M0 is complete only when:

- the repository remains private;
- migration disposition is documented;
- setup works from a fresh clone;
- one supported CLI and MCP entry point start and report capabilities;
- core runtime has no dependency on a product repository;
- all nine M0 commands meet their documented contracts;
- the empty-board regression passes;
- each mutation is previewed, scoped, transactional, reopen-validated, evidenced, and recoverable;
- failure cannot silently overwrite valid source;
- compatibility states are evidence-based;
- tests cannot mask failures;
- scans find no credentials, product leakage, or unexplained fixed paths;
- deferred work and limitations are explicit;
- the release candidate is tied to an exact commit and evidence bundle.

If a gate fails at the deadline, M0 is reported incomplete. The gate is not weakened.

## 13. Quality policy

For this project, “perfect” means truthful claims and controlled failure:

- no silent fallback;
- no lossy write presented as success;
- no readiness claim without required evidence;
- no AI conclusion elevated above deterministic checks and human review;
- no version-support claim without a tested fixture;
- no masked test result;
- no external-engine output accepted without revalidation;
- no product default in the universal core.

Defect priority is: data loss/security; false success/readiness; connectivity/identity corruption; transaction/rollback; compatibility; incorrect calculations; API/UX; performance/polish.

## 14. Main risks

| Risk | Control |
|---|---|
| Seven days expands into a full EDA rewrite | Freeze M0 to the vertical slice |
| Older formats are corrupted | Read-only default and operation-level round-trip proof |
| Old code imports product coupling | Migration ledger, CI scan, manual review |
| AI applies ambiguous edits | Exact targets, immutable previews, explicit apply, stale-plan rejection |
| Patch versions differ | Record and test exact builds |
| IPC is absent/incomplete | Explicit degradation to CLI/file inspection |
| External engines change | Pin and isolate adapters; revalidate output |
| Cleanup masks failure | Preserve first non-zero status and regression-test it |
| Evidence goes stale | Hash all inputs and outputs |
| “Universal” is overstated | Generate the compatibility matrix from tests |
| Safety checks become compliance claims | Scoped findings and human-review states |
| Private data leaks | Least privilege, private repo, synthetic fixtures, scans |

## 15. After M0

- M1: local terminal chatbot over capability-scoped Logic2Board services.
- M2: electrical knowledge kernel, deterministic rule engine, provenance, units, tolerances, and evaluation harness.
- M3: Developer Knowledge Studio for user-supplied local files, extraction review, retrieval indexes, knowledge-pack compilation, and optional model-adapter training.
- M4: controlled schematic authoring and circuit synthesis, including experimental SKiDL, atopile, and tscircuit adapters.
- M5: simulation and circuit verification through native KiCad/ngspice plus optional open-source engines.
- M6: constraint-driven placement, visual review, return-path checks, and explainable layout suggestions.
- M7: routing backends and route validation, beginning with isolated Freerouting and other reproducible open-source engines.
- M8: sourcing, CAD provenance, and live-provider evidence isolated from suitability decisions.
- M9: manufacturing outputs, DFM/panelization adapters, supplier feedback, and independently gated release evidence.
- M10: broader KiCad/OS compatibility, alternative EDA interchange, ecosystem promotion, migration tooling, and the curated production knowledge edition.

A product repository consumes a versioned L2B release through a project profile and retains its own requirements, safety decisions, and evidence. Product designs never become generic L2B fixtures.
