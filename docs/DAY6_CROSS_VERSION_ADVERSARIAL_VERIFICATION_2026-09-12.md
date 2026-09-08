# Day 6 cross-version and adversarial verification

## Scope and evidence categories

This report records M0 hardening only. It adds no mutation operation: the sole enabled mutation remains `move_footprint` through `kicad-pcb-20260206-move-footprint-v1`. The adapter remains provisional and native write maturity remains `insufficient_evidence`.

The automated adversarial suite uses only newly-authored, small synthetic fixtures. Its native-process cases are simulated runners; they exercise the application error boundary, not KiCad-version compatibility. Windows filesystem behavior is exercised on Windows where the platform capability is available. A skipped link-capability test reports the missing capability and is not native or filesystem evidence.

## Coverage added

- malformed and truncated PCB input is refused without a source write;
- unknown `polygon` data survives the bounded position splice; paths with spaces and Unicode round-trip and roll back exactly;
- a source edit between staging and replacement is detected at the final replacement boundary and is not overwritten;
- read-only source behavior is safe: either the platform refuses replacement with the original bytes retained, or a successful transaction rolls back exactly;
- traversal/outside-root, symbolic-link, transaction-storage alias, stale-plan, interrupted-stage, replacement, native-failure, rollback-divergence, and stale-evidence cases remain rejected by the transaction/evidence suites;
- injected native timeout, non-zero exit, malformed report, and cleanup failure behavior is tested. Cleanup failures are diagnostic only when an earlier operational failure exists, so they cannot replace or hide it;
- CLI and MCP preview parity is checked through their shared transaction application service;
- the boundary suite scans core roots for product references and fixed machine paths. It continues to exclude dependency directories and Git metadata from content scanning.

Windows symlink and junction creation was denied with `EPERM` in this unelevated sandbox, so neither is recorded as verified filesystem evidence. Existing path policy rejects link roots and link sources, validates canonical real paths, and rejects transaction-storage links. A junction test is intentionally only enabled when the runner can create one; absence is reported as a capability gap, not a pass.

## Compatibility status

KiCad **10.0.3** is the only locally observed native KiCad version. Its existing Day 4 staged DRC evidence is unchanged: it executed and retained three violations, including one unconnected item. It does not prove routed-connectivity preservation, DRC-clean routed-board mutation, fabrication readiness, or general KiCad write support.

No local KiCad 9, 8, 7, or 6 runtime was observed in this verification. Descriptor selection and synthetic fixtures may test their declaration/refusal paths, but are not native-version evidence. CI results must be reported separately; no uncontrolled binary download is used to create a version claim. External EDA engines remain optional.

## Operational verification record

`npm run check`, `npm test` (63 tests), and `npm run verify:boundary` passed in the native Windows sandbox. The sandbox denied Node-to-KiCad child-process execution; the approved, read/execute-only `npm run doctor` run then observed KiCad 10.0.3 and its DRC/ERC/export capability probes. This elevation is not a write approval and did not modify the configured KiCad installation.

Fresh-disposable-clone rehearsal passed for candidate commit `35556c4241f7cb94f4c164a3847afaa3fad9da1e`: local Git clone, detached checkout, the then-current no-lockfile install command, `npm run check`, `npm test` (63 passing), and `npm run verify:boundary`. That historical install observation is superseded by the Day 7 authoritative `npm ci --ignore-scripts` command and tracked lockfile. The uniquely named system-temp clone was removed after the run. GitHub Actions is recorded after push. Runtime plans, transactions, backups, evidence manifests, DRC reports, KiCad settings, and clone outputs remain untracked by design.
