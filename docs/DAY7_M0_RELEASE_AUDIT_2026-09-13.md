# Day 7 M0 release-candidate audit

**Milestone day:** 2026-09-13

**Audit host date:** 2026-09-08 (host clock)

**Required starting commit:** `6652b8682d3684dcc1a76d18c71fc9b662a9bf46`

**Scope:** M0 only; no M1 work

**Decision:** **blocked — do not tag**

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

M0 cannot be declared complete because there is no runnable MCP server entry
point exposing and reporting the nine-command M0 surface. The existing
`runMutationTool` module is a transport-neutral seam for preview, apply, and
rollback only. It calls the same transaction services as the CLI, but a seam is
not the required MCP interface. Implementing a protocol transport during the
release audit would expand beyond a release-blocker correction, so the gate is
left intact and the release is blocked.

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
| One supported MCP entry point starts and reports capabilities | `blocked` | No MCP server/transport entry point exists. The three-operation seam is not sufficient. |
| All nine M0 commands meet documented CLI contracts | `verified` | Day 7 workflow test exercises doctor, compatibility, inspect, maturity, validate, preview, apply, evidence, and rollback. |
| CLI and MCP call the same application services | `provisional` | Mutation preview/apply/rollback share transaction services and preview parity is tested; read commands, doctor, compatibility, and evidence have no MCP transport coverage. |
| Core runtime has no product-repository dependency | `verified` | Dependency tree contains the workspace only; boundary scan passes. |
| Failure cannot silently overwrite valid source | `verified` | Malformed, stale, concurrent, staged, native, replacement, and rollback-divergence paths are tested. |
| Compatibility states are evidence-based | `provisional` | Exact file revisions have synthetic tests; only native 10.0.3 is observed. Generations 6–9 have no native runtime evidence. |
| Tests cannot mask failures | `verified` | Native failure remains primary if cleanup also fails; a cleanup-only failure is surfaced. |
| No credentials or product leakage | `verified` | Secret-pattern and product-boundary scans pass; fixtures are synthetic and product-neutral. |
| No unexplained fixed paths or legacy scope | `verified` | Runtime discovery embeds no install path. Historical fixed-path and product names occur only in policy/migration evidence. |
| Runtime artifacts absent from Git | `verified` | No plan, transaction, backup, manifest, DRC report, KiCad local settings, or disposable clone is tracked. Ignore rules cover them. |
| Dependency and license audit | `verified` | Lockfile has zero external packages; package and repository declare CC0-1.0; npm audit reports zero vulnerabilities. |
| Deferred work and limitations explicit | `verified` | Consolidated register and follow-up backlog are linked below. |
| Candidate tied to exact commit, CI, evidence, and rollback | `provisional` | Exact commit and CI URL are supplied in the delivery record; bounded runtime IDs/paths are intentionally not committed. |

Because one mandatory criterion is `blocked`, the plan's definition-of-done
rule requires M0 to be reported incomplete. No annotated release-candidate tag
is permitted by the current release policy.

## Claim audit

| Claim area | State | Audit result |
|---|---|---|
| README current status | `verified` | Updated from Day 5 wording to the Day 7 blocked decision; no readiness claim. |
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
| Day 3–6 historical totals | `verified` | Historical reports retain their observed totals; the current Day 7 suite has 65 tests and 35 syntax-checked modules. |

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
