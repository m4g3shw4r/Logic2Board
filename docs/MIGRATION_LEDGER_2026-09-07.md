# Day 1 migration ledger

**Source repository:** `m4g3shw4r/L2B`  
**Source revision reviewed:** `c3c849c`  
**Destination:** `m4g3shw4r/Logic2Board`  
**Review method:** private GitHub read access; source repository left unchanged.

## Decision

No application source code is copied into Logic2Board on Day 1. The earlier repository contains valuable work, but its current boundaries do not meet the M0 safety, compatibility, and product-independence contract. Its ideas, focused algorithms, and tests will be migrated only through small reviewed units.

## Inventory and disposition

| Source area | Observed role | Day 1 decision | Reason |
|---|---|---|---|
| Root README | Independent-platform boundary and package summary | Reference only | Good ownership intent; rewrite documentation for the new repository |
| Root ignore rules | Ignores dependencies, logs, environments, generated outputs | Migrated and extended | Generic and useful; new ignores add transactions/evidence |
| `packages/kicad10-mcp` | KiCad 10 MCP, inspection, ERC, compilation, visual tools, transactions, routing, zones, fabrication, simulation | Quarantine and decompose | Entry point registers roughly 43 heterogeneous tools; hard-codes a Windows KiCad path; server identity is `calton-kicad10`; read/write boundaries are mixed; it is KiCad-10-specific |
| `packages/kicad10-mcp/src/index-v3.mjs` | Main KiCad server entry point | Do not copy | Fixed `D:\\K1CAD` and KiCad-share paths violate M0 portability; adapter discovery, policy, transaction, and tool registration need separate modules |
| `packages/kicad10-mcp/src/index-v4.mjs` | Compatibility wrapper importing v3 | Do not copy | Ambiguous versioning and no independent behavior |
| `packages/component-sourcing-mcp` | Provider queries, candidate evaluation, CAD/evidence acquisition | Quarantine and later redesign | Server identity uses `calton-component-sourcing`; online credential handling, downloads, static data, and scoring are co-located; provider data must remain evidence rather than suitability proof |
| `packages/component-sourcing-mcp/src/index-v4.mjs` | Sourcing MCP entry point | Do not copy | A monolithic entry point with many external providers and write-capable asset download; needs isolated provider adapters and transaction/provenance policies |
| Electrical-truth logic/database | Formula, safety, derating, and PCB-rule data | Extract only after provenance audit | Earlier audit found incomplete provenance and project-oriented defaults; generic formulas may move only with typed inputs, units, applicability, and source revision |
| Templates | Generic KiCad starting material | Unverified; inspect later | README mentions templates, but current source-tree locations were not confirmed through the available source interface |
| Test runners | Package-local tests | Reuse test ideas, not test conclusions | Earlier audit found cleanup paths that could mask failures; tests must be ported as independent behavioral tests |
| Manufacturing/routing/simulation tools | Advanced optional capabilities | Defer beyond M0 vertical slice | M0 requires safe inspection, maturity, one bounded edit, native validation, evidence, and rollback before advanced operations |

## Specific findings informing the rewrite

- The KiCad server package is named `@l2b/kicad10-mcp`, but its visible MCP identity is `calton-kicad10`.
- Its default configuration derives `KICAD_CLI_PATH` and KiCad library paths from a fixed `D:\\K1CAD` installation.
- The entry point mixes path policy, native process execution, S-expression parsing, validation, temporary-file cleanup, and tool registration.
- The earlier source uses a guarded editing model in some tools, but the interface cannot be treated as wholly read-only.
- The sourcing package correctly avoids exposing configured secrets in status output, but credential-driven network calls and write-capable asset acquisition need their own policy and evidence boundary.
- The old repository’s independent ownership intention is retained; product files are excluded from this destination.

## Required preconditions for later migration

A source module may move only when all are satisfied:

1. Its license and upstream/provenance are recorded.
2. Its inputs, outputs, side effects, and failure modes are documented.
3. It has no product references or fixed machine paths.
4. It has one authoritative entry point.
5. It passes direct behavioral tests whose cleanup cannot hide a prior failure.
6. Writes are previewed, scoped, transactional, and reopen-validated.
7. The supported KiCad versions and operations are declared by capability.

## Day 3 disposition

The design-intelligence implementation is newly authored from documented KiCad format contracts. No code from the quarantined MCP or sourcing packages was copied into core. Parser and regression ideas were independently implemented with synthetic fixtures. Upstream format references and exact coverage are recorded in [the Day 3 contract](DAY3_DESIGN_INTELLIGENCE.md).

## Day 1 result

Logic2Board starts with a neutral Node 20 workspace, repository policy, security guidance, contribution rules, a migration ledger, and executable boundary checks. The legacy L2B repository remains intact and is the controlled source for later audit-led extraction.
