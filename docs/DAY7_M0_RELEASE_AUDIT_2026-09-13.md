# Day 7 M0 release-candidate audit

**Milestone day:** 2026-09-13

**Audit host date:** 2026-09-08 (host clock)

**Required starting commit:** `6652b8682d3684dcc1a76d18c71fc9b662a9bf46`

**Scope:** M0 only; no M1 work

**Decision:** **M0 blocker closed locally — tag only after exact-commit CI**

The repository started clean on `main`, with `HEAD`, `main`, and
`origin/main` all at the required commit. The Day 7 change commit is identified
by `git rev-parse HEAD` in the delivery record and CI URL; a Git commit cannot
self-embed its own object ID.

## Decision basis

The synthetic CLI vertical slice is reproducible on the one observed native
runtime, KiCad CLI 10.0.3. It previews without writing, applies the exact plan
ID, validates the staged copy with native DRC, emits fresh hash-bound evidence,
rolls back, and restores the original SHA-256. That evidence does not promote
the mutation: the native report contains three violations and one unconnected
item, so mutation maturity remains `insufficient_evidence`.

The focused blocker-closure work adds a runnable stdio MCP entry point exposing
exactly the nine M0 tools. Spawned-process tests complete initialization, list
and validate schemas, call every tool, execute the full synthetic transaction
workflow, reject authority expansion and malformed requests, preserve protocol
stdout, and close cleanly on EOF. CLI and MCP both call the same application
command service. See `M0_MCP_BLOCKER_CLOSURE_2026-09-08.md`.

## Evidence-state vocabulary

| State | Audit meaning |
|---|---|
| `verified` | Direct observation or deterministic comparison passed in its stated scope. |
| `provisional` | Partial or synthetic evidence exists, but the broader claim is not proven. |
| `unknown` | Required runtime or semantic evidence is absent. |
| `conflicting` | Two relevant observations or claims disagree. |
| `stale` | Evidence no longer binds the current input/output or text describes a superseded current state. |
| `blocked` | A mandatory M0 gate is unmet. |

## M0 acceptance checklist

This checklist is derived from sections 1, 9, 10, 11, and 12 of the one-week
execution plan.

| Exit criterion | State | Result and evidence |
|---|---|---|
| Repository remains private | `verified` | GitHub repository metadata was checked during delivery; the final CI record identifies the exact commit. |
| Migration disposition is documented | `verified` | `MIGRATION_LEDGER_2026-09-07.md` records provenance, quarantine, and rewrite decisions. |
| Setup works from a fresh clone | `verified` | Lockfile-based clean-room install and mandatory suites pass; see `M0_CLEAN_ROOM_REHEARSAL.md`. |
| Discover installed KiCad without guessing | `verified` | `doctor` observed exactly 10.0.3 from `L2B_KICAD_CLI`; missing/multiple-install paths are tested. |
| Inspect a generic project without writing | `verified` | Read-only fixture inspection and byte/hash checks pass. |
| Build and validate the normalized model | `verified` | Schema, parser limits, identity, provenance, and adapter-selection tests pass. |
| Classify maturity independently of ERC/DRC | `verified` | Six states exist; the zero-population regression remains blocked despite fabricated zero-DRC input. |
| Preview one bounded edit without writing | `verified` | Only `move_footprint` revision 20260206 previews; pre-preview and post-preview hashes match. |
| Apply exact immutable plan transactionally | `verified` | Exact plan ID, source-hash precondition, allowed root, staging, final-boundary hash check, and atomic replacement are tested. |
| Reopen and validate with native KiCad | `provisional` | KiCad 10.0.3 staged DRC executes, but its one unconnected-item finding prevents promotion. |
| Emit evidence with inputs, versions, changes, findings, and hashes | `verified` | Runtime manifest includes these fields and is fresh only for the committed output hash. Readiness remains `insufficient_evidence`. |
| Recover from a committed operation | `verified` | Rollback restores the exact original SHA-256; divergence and recovery-hash failures are rejected. |
| One supported CLI entry point starts | `verified` | The CLI starts and all nine documented commands have contract coverage. |
| One supported MCP entry point starts and reports capabilities | `verified` | The actual stdio entry point completes initialize/initialized and lists exactly nine tools. |
| All nine M0 commands meet documented CLI contracts | `verified` | Day 7 workflow test exercises doctor, compatibility, inspect, maturity, validate, preview, apply, evidence, and rollback. |
| CLI and MCP call the same application services | `verified` | Both transports invoke `runM0Command`; spawned MCP and CLI suites exercise all nine contracts. |
| Core runtime has no product-repository dependency | `verified` | Runtime dependencies are protocol/schema libraries only; boundary scan passes. |
| Failure cannot silently overwrite valid source | `verified` | Malformed, stale, concurrent, staged, native, replacement, and rollback-divergence paths are tested. |
| Compatibility states are evidence-based | `provisional` | Exact file revisions have synthetic tests; only native 10.0.3 is observed. Generations 6–9 have no native runtime evidence. |
| Tests cannot mask failures | `verified` | Native failure remains primary if cleanup also fails; a cleanup-only failure is surfaced. |
| No credentials or product leakage | `verified` | Secret-pattern and product-boundary scans pass; fixtures are synthetic and product-neutral. |
| No unexplained fixed paths or legacy scope | `verified` | Runtime discovery embeds no install path. Historical fixed-path and product names occur only in policy/migration evidence. |
| Runtime artifacts absent from Git | `verified` | No plan, transaction, backup, manifest, DRC report, KiCad local settings, or disposable clone is tracked. Ignore rules cover them. |
| Dependency and license audit | `verified` | Exact MCP server 2.0.0, MCP core 2.0.0, and Zod 4.5.4 packages are locked; all report MIT; npm audit reports zero vulnerabilities. |
| Deferred work and limitations explicit | `verified` | Consolidated register and follow-up backlog are linked below. |
| Candidate tied to exact commit, CI, evidence, and rollback | `provisional` | Exact commit and CI URL are supplied in the delivery record; bounded runtime IDs/paths are intentionally not committed. |

No mandatory M0 criterion remains blocked by implementation evidence. The
documented `m0-rc.1` annotated tag is permitted only after the exact tested
commit passes both Windows and Ubuntu CI; it is not a production-readiness
claim.

## Claim audit

| Claim area | State | Audit result |
|---|---|---|
| README current status | `verified` | Documents the runnable MCP server, host authority boundary, and conditional RC process; no readiness claim. |
| Installation | `verified` | `npm ci --ignore-scripts` is authoritative and backed by the tracked lockfile. |
| File-adapter coverage | `provisional` | Exact revisions are selected and synthetically tested; all file adapters remain subset readers. |
| Mutation adapter | `provisional` | Only `kicad-pcb-20260206-move-footprint-v1` is enabled. |
| Native validation | `provisional` | Native DRC execution is verified only on KiCad 10.0.3; DRC findings prevent a stronger write claim. |
| Maturity/readiness | `verified` | Evidence and command results remain `insufficient_evidence` or blocked; zero DRC does not imply readiness. |
| Evidence freshness | `verified` | Manifest integrity and output-hash freshness are deterministic; rollback makes the prior applied-output evidence stale. |
| Routed connectivity | `unknown` | Physical routed-connectivity preservation is not implemented or proven. |
| General KiCad writing | `blocked` | Explicitly unsupported outside the single revision/operation adapter. |
| Native Windows link defenses | `unknown` | Policy code rejects links, but symlink/junction creation returned `EPERM` in the unelevated sandbox. |
| KiCad 6–9 native behavior | `unknown` | No native runtimes were observed. Synthetic format/descriptor evidence is not runtime evidence. |
| Day 3–6 historical totals | `verified` | Historical reports retain their observed totals; blocker closure has 68 tests and 38 syntax-checked modules. |

## Audit commands

The delivery record captures exact output and totals for:

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run verify:boundary
npm run doctor
node scripts/probe-native-read.mjs
npm audit --ignore-scripts
git diff --check
git status --ignored --short
```

Secret patterns, tracked runtime paths, product-boundary terms, fixed paths,
dependency declarations, licenses, and CLI/MCP imports were also inspected.
Machine paths, plan IDs, transaction IDs, and runtime manifests are not copied
into tracked audit documents.

## Related release records

- [Consolidated limitation register](M0_LIMITATIONS.md)
- [Clean-room rehearsal](M0_CLEAN_ROOM_REHEARSAL.md)
- [M0 release notes](M0_RELEASE_NOTES.md)
- [Exact compatibility contract](COMPATIBILITY.md)
