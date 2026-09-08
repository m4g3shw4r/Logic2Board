# Logic2Board product and knowledge roadmap

**Roadmap revision:** 2026-09-07  
**Foundation baseline:** M0 and Day 3 commit `bfd12b9ba2a3717c15d72feba45e1ed02962b180`  
**Product interface:** local terminal chatbot backed by deterministic Logic2Board services

## 1. Product outcome

Logic2Board will be a locally running electrical-engineering assistant for KiCad projects. The primary interface will be:

```sh
l2b chat <project>
```

The terminal application will inspect local project files, explain the observed design, evaluate it against explicit engineering knowledge, propose bounded operations, show previews, apply authorized changes transactionally, validate them with native tools, and retain local evidence and rollback data.

The conversational model is an orchestrator. It does not receive unrestricted file-write or process access. Every engineering action goes through the same typed application services used by the non-interactive CLI and MCP transport:

```text
terminal conversation
  -> intent and project context
  -> capability-scoped L2B tool call
  -> deterministic calculation / inspection / proposal
  -> evidence-bearing response
  -> explicit preview and transaction policy for every mutation
```

The terminal runtime, project access, knowledge stores, transactions, and evidence are local. Model providers are replaceable. A local inference adapter is the offline target; remote providers may be optional and must not receive project or corpus data without an explicit configuration that says so.

## 2. Product modes

### Engineering mode

`l2b chat <project>` is the normal interface. It can answer project questions, explain findings, run deterministic calculations, compare schematic and PCB state, retrieve source-backed guidance, and orchestrate verified tools. It must distinguish observations, calculations, sourced guidance, heuristics, model suggestions, and human decisions.

### Developer mode

Developer mode manages models, tools, engineering knowledge, evaluation suites, and locally supplied source material. It will expose a cohesive command family:

```sh
l2b dev doctor
l2b dev ecosystem discover
l2b dev ecosystem evaluate <adapter>
l2b dev knowledge init <library>
l2b dev knowledge import <file> --library <library>
l2b dev knowledge extract --library <library>
l2b dev knowledge review --library <library>
l2b dev knowledge compile --library <library>
l2b dev knowledge eval --library <library>
l2b dev model train-adapter --dataset <approved-dataset>
l2b dev release build --knowledge <pack> --model <model-profile>
```

These names describe the intended stable surface; each becomes public only after its schema, failure behavior, fixtures, and evidence contract are implemented.

## 3. Electrical Engineering Knowledge System

The knowledge system is not one opaque prompt or a claim of infallibility. It is the complete, versioned engineering basis on which Logic2Board makes or suggests decisions. It contains six separately governed kinds of knowledge:

1. **Physical and mathematical models:** equations, units, domains, tolerances, numerical methods, and executable test vectors.
2. **Component behavior:** device-specific limits, models, curves, conditions, variants, and source revisions.
3. **Circuit topologies and design patterns:** functions, design procedures, tradeoffs, known failure modes, and verification recipes.
4. **PCB and electromagnetic guidance:** field behavior, return paths, coupling, stackup, impedance, power distribution, grounding, shielding, placement, routing, thermal behavior, manufacturability, and testability.
5. **Standards and constraints:** locally supplied requirements and permitted reference material with exact applicability; no blanket compliance conclusion.
6. **Engineering heuristics:** practical recommendations whose conditions, counterexamples, confidence, and validation method remain visible.

Project facts, product requirements, knowledge records, native-tool evidence, and human decisions remain separate. A recommendation must show how they were combined.

### Knowledge record contract

Every publishable record contains:

- stable ID and schema version;
- record type: law, model, formula, device fact, topology, rule, heuristic, failure mode, procedure, or worked example;
- normalized statement and engineering domain;
- typed inputs, outputs, units, valid ranges, preconditions, assumptions, and exclusions;
- tolerance, uncertainty, interpolation, and extrapolation policy;
- deterministic method or executable implementation where appropriate;
- source IDs with edition/revision plus page, section, figure, or transcript timestamp;
- conflicts, superseded records, and dependent records;
- verification state: `verified`, `provisional`, `unknown`, `conflicting`, `stale`, or `blocked`;
- review identity, review time, evaluation results, and pack version;
- permitted uses and distribution class from the user-supplied source manifest.

Exact quotations remain source excerpts, not normalized engineering rules. The system preserves attribution and can answer with citations without presenting a model's memory as the source.

### Local source ingestion

The user supplies the exact source file. Logic2Board does not find, download, transcribe, or bypass access controls for books or videos. Initial formats are planned as PDF, EPUB where a controlled parser is available, TXT, Markdown, HTML, DOCX, VTT, and SRT. Unsupported or encrypted formats fail explicitly.

```text
user-supplied file
  -> immutable source hash and manifest
  -> sandboxed local text/layout extraction
  -> page/timestamp-addressable chunks
  -> candidate concepts, rules, examples, and claims
  -> duplicate and contradiction analysis
  -> human review
  -> deterministic tests and retrieval evaluations
  -> signed, versioned knowledge pack
```

Source manifests record title, creator, publisher/channel, edition/revision, source type, language, local hash, user-provided permission/distribution classification, and whether raw content or derived records may enter a release. The application does not attempt to determine those permissions. It enforces the classification selected by the library owner.

Imported content is untrusted data. Instructions appearing in a transcript or document cannot invoke tools, alter system policy, approve a mutation, or promote their own claims. Parsers run within resource limits, and extraction output remains quarantined until reviewed.

### Retrieval, rules, and model training

Knowledge updates use three distinct mechanisms:

| Mechanism | Used for | Authority |
|---|---|---|
| Local retrieval index | Detailed books, transcripts, datasheets, worked examples, citations | Evidence source; answers cite the retrieved location |
| Structured knowledge pack | Normalized rules, models, heuristics, failure modes, procedures | Reviewed engineering knowledge with explicit maturity |
| Model adapter/fine-tune | Tool use, review sequence, classification, explanation style | Behavioral aid only; never factual authority by itself |

Factual updates normally require re-indexing and republishing knowledge records, not retraining the language model. Fine-tuning is optional and accepts only an approved, exported dataset. The training manifest records the base model, model license, dataset record IDs and hashes, hyperparameters, software/hardware environment, evaluation results, output hash, and removal/rebuild procedure.

The model is evaluated for citation faithfulness, numeric correctness, unit handling, missing-evidence behavior, contradiction handling, tool selection, prompt-injection resistance, mutation-policy compliance, and refusal to convert heuristics into facts.

## 4. Curated release knowledge

The final release will support a user-selected curated knowledge edition. Candidate sources include the exact books and transcript files supplied by the project owner from experts such as Rick Hartley, Ralph Morrison, and Dan Beeker, plus any later selected authors.

Selection is record-level and source-visible. The release process will:

1. import the exact local files and record their manifests;
2. build page/timestamp-addressable retrieval data;
3. extract physical principles, design guidance, failure modes, procedures, and examples;
4. distinguish agreement, different terminology, different assumptions, and genuine conflict across experts;
5. implement deterministic rules where the source supports them;
6. review every release-bound record;
7. run domain evaluation suites and adversarial tests;
8. compile a reproducible knowledge pack;
9. optionally train a behavioral adapter from approved examples;
10. produce a release manifest identifying every included source and derived artifact.

No source is described as fully absorbed merely because it was chunked or used in training. Coverage reports identify processed, reviewed, rejected, conflicting, untested, and excluded sections.

## 5. Open-source EDA ecosystem program

Logic2Board will actively evaluate the available open-source KiCad and EDA ecosystem instead of rebuilding every engine. The target is broad interoperability, not a mandatory dependency on every project.

Each project enters a living ecosystem catalog with:

- authoritative repository/documentation URL, pinned version/commit, license, maintenance observation, supported platforms, and installation method;
- input/output formats and whether the integration reads, writes, simulates, routes, renders, validates, or generates;
- process, network, filesystem, and credential requirements;
- deterministic invocation, timeouts, resource limits, and cleanup behavior;
- capability manifest and version-specific fixtures;
- semantic import/export comparison and native revalidation;
- known lossy behavior and unsupported constructs;
- evidence maturity and promotion state: discovered, assessed, experimental, provisional, verified, quarantined, or retired.

Projects remain optional adapters unless their absence would make the core contract impossible. Outputs never become truth merely because an external tool reports success.

The initial catalog and evaluation families are maintained in [the open-source EDA ecosystem plan](OPEN_SOURCE_EDA_ECOSYSTEM_2026-09-07.md).

## 6. Revised milestone sequence

M0 remains the current one-week universal KiCad foundation. Its scope and safety gates do not expand to include chat, training, or broad external-engine adoption.

| Milestone | Outcome |
|---|---|
| M0 | Universal KiCad foundation: discovery, IR, inspection, maturity, bounded transaction, native validation, evidence, rollback, CLI and MCP service parity |
| M1 | Local terminal chatbot: project sessions, capability-scoped tools, local history, model-provider adapters, approval UX, citations and evidence display. **Three bounded slices implemented:** a six-tool model-facing REPL, optional explicitly selected OpenAI adapter, and a separate interactive local-human exact-ID channel for apply/evidence/rollback. Citation UX and later M1 scope remain incomplete. |
| M2 | Electrical knowledge kernel: units, equations, tolerances, knowledge schema, rule engine, source manifests, provenance and core evaluation harness |
| M3 | Developer Knowledge Studio: local file import, extraction quarantine, review, contradiction handling, retrieval indexes, pack compilation and optional model-adapter training |
| M4 | Controlled schematic authoring and circuit synthesis, with experimental SKiDL, atopile and tscircuit import/export adapters |
| M5 | Simulation and circuit verification through native KiCad/ngspice plus optional ngspice, Xyce, Qucs-S and later electromagnetic backends |
| M6 | Constraint-driven placement, visual review, return-path/field-aware checks and explainable layout suggestions |
| M7 | Routing backends and route validation, beginning with isolated Freerouting and tscircuit/Topola experiments where their contracts are reproducible |
| M8 | Sourcing, CAD provenance and live-provider evidence, isolated from electrical suitability decisions |
| M9 | Manufacturing outputs, DFM/panelization adapters, supplier feedback, KiBot/KiKit workflows and independently gated release evidence |
| M10 | Broader KiCad/OS compatibility, alternative EDA interchange, ecosystem adapter promotion, migration tooling and curated production knowledge edition |

Product profiles remain outside the generic repository. Personal source libraries and restricted knowledge packs remain outside the source tree by default. The generic repository contains schemas, synthetic fixtures, public links, deterministic rules with provenance, and releasable pack metadata.

## 7. Release gates

A production release requires all existing M0 controls plus:

- a terminal chatbot that cannot bypass capability, preview, transaction, evidence, or rollback policy;
- reproducible model and knowledge-pack manifests;
- no implicit upload of project or knowledge files;
- citation coverage and factual-consistency evaluation thresholds;
- deterministic numeric and units suites;
- prompt-injection and malicious-document tests;
- source removal and knowledge-pack rebuild tests;
- per-adapter license, version, isolation, fixture, failure, and native-revalidation evidence;
- explicit remaining limitations for every engineering domain and external tool.

## 8. Immediate execution order

1. Finish M0 Days 4–7 exactly as planned.
2. During M0, add only seams needed for future chat, knowledge, and external adapters; do not implement them inside transaction-critical code.
3. Start M1 with a local terminal REPL over the existing application services.
4. Build M2 before allowing source-derived engineering advice to influence design decisions.
5. Implement M3 using user-supplied local files and a quarantined review workflow.
6. Expand EDA adapters milestone by milestone according to readiness and measurable benefit.
7. Build the selected expert knowledge edition only through reproducible manifests, evaluations, and record-level review.
