# M0 clean-room rehearsal

## Contract

The rehearsal uses a disposable local clone detached at the exact candidate
commit, installs from `package-lock.json`, isolates KiCad configuration and
documents, and copies only the synthetic fixture into a separate disposable
project root. No command accepts a product path. Runtime plans, backups,
transactions, DRC reports, settings, and manifests stay under disposable or
ignored directories.

The delivery run records the exact commit, command totals, native version,
original/applied/rollback hashes, evidence freshness, CI URL, and cleanup
result. The runtime plan ID, transaction ID, executable path, and temporary
paths are deliberately not committed.

## Observed delivery result

The successful Windows delivery rehearsal produced the following bounded
record. The final candidate commit is supplied by the delivery report and CI
URL because a Git commit cannot include its own object ID.

| Observation | Result |
|---|---|
| Install | `npm ci --ignore-scripts` passed; zero external packages and zero reported vulnerabilities |
| Syntax | 35 modules passed |
| Tests | 65 passed, 0 failed, 0 skipped |
| Product boundary | passed |
| Native KiCad | 10.0.3 only |
| Compatibility native state | `verified` for 10.0.3 discovery/capability probes only |
| Read-only validate | `insufficient_evidence` (expected exit 2) |
| Mutation adapter | `kicad-pcb-20260206-move-footprint-v1`, provisional |
| Original SHA-256 | `2681f119728107da6b052f1b17fe432b2866f443745109f9e4ce3af7b529aad2` |
| Applied SHA-256 | `f0644487afd2988a1a66cd6b5b4282b44c7dd42e1e55320a0c136826998ac205` |
| Rollback SHA-256 | `2681f119728107da6b052f1b17fe432b2866f443745109f9e4ce3af7b529aad2` |
| Native staged DRC | process passed; 3 violations; 1 unconnected item |
| Evidence | fresh before rollback; `insufficient_evidence`; stale after rollback |
| Cleanup | passed; disposable clone and runtime project removed |

Hashes above describe the checked-out Windows working-tree bytes used by the
transaction. They are not generalized fixture hashes across Git line-ending
configurations.

## Reproducible PowerShell sequence

Run this from the repository root after setting `L2B_KICAD_CLI` to a controlled
KiCad CLI. The sequence preserves the first failure if cleanup also fails.

```powershell
$ErrorActionPreference = 'Stop'
$candidate = git rev-parse HEAD
$sourceRepository = (Get-Location).Path
$runRoot = Join-Path ([IO.Path]::GetTempPath()) ('l2b-m0-' + [guid]::NewGuid().ToString('N'))
$clone = Join-Path $runRoot 'clone'
$project = Join-Path $runRoot 'synthetic-project'
$primaryFailure = $null

try {
  if (-not $env:L2B_KICAD_CLI) { throw 'L2B_KICAD_CLI is required' }
  New-Item -ItemType Directory -Force -Path $runRoot, $project | Out-Null
  git clone --no-local $sourceRepository $clone
  Push-Location $clone
  try {
    git checkout --detach $candidate
    if ((git rev-parse HEAD) -ne $candidate) { throw 'Candidate checkout mismatch' }

    $env:KICAD_CONFIG_HOME = Join-Path $runRoot 'kicad-config'
    $env:KICAD_DOCUMENTS_HOME = Join-Path $runRoot 'kicad-documents'
    New-Item -ItemType Directory -Force -Path $env:KICAD_CONFIG_HOME, $env:KICAD_DOCUMENTS_HOME | Out-Null

    npm ci --ignore-scripts
    npm run check
    npm test
    npm run verify:boundary
    npm run doctor
    npm run compatibility

    node apps/cli/bin/l2b.mjs inspect fixtures/kicad/synthetic/pair.net
    node apps/cli/bin/l2b.mjs maturity fixtures/kicad/v10/outline-only-board.kicad_pcb
    $validation = node apps/cli/bin/l2b.mjs validate fixtures/kicad/synthetic/pair.net
    if ($LASTEXITCODE -ne 2) { throw 'Read-only validate must report insufficient evidence with exit 2' }
    $validation | ConvertFrom-Json | Out-Null

    $board = Join-Path $project 'generic.kicad_pcb'
    Copy-Item -LiteralPath fixtures/kicad/synthetic/pair.kicad_pcb -Destination $board
    $originalHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $board).Hash.ToLowerInvariant()

    $preview = node apps/cli/bin/l2b.mjs preview move_footprint --source $board --reference R1 --x 12 --y 13 --root $project | ConvertFrom-Json
    if ($preview.outcome -ne 'pass') { throw 'Preview failed' }
    $applied = node apps/cli/bin/l2b.mjs apply $preview.planId --root $project | ConvertFrom-Json
    if ($applied.outcome -ne 'pass') { throw 'Apply failed' }
    $appliedHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $board).Hash.ToLowerInvariant()
    if ($applied.transaction.validation.native.outcome -ne 'pass') { throw 'Native staged validation did not run' }

    $evidence = node apps/cli/bin/l2b.mjs evidence $applied.transaction.transactionId --root $project | ConvertFrom-Json
    if ($evidence.outcome -ne 'pass' -or $evidence.freshness.state -ne 'fresh') { throw 'Evidence was not fresh' }
    if ($evidence.manifest.readiness -ne 'insufficient_evidence') { throw 'Readiness was promoted unexpectedly' }

    $rollback = node apps/cli/bin/l2b.mjs rollback $applied.transaction.transactionId --root $project | ConvertFrom-Json
    if ($rollback.outcome -ne 'pass') { throw 'Rollback failed' }
    $rollbackHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $board).Hash.ToLowerInvariant()
    if ($rollbackHash -ne $originalHash) { throw 'Original hash was not restored' }

    [ordered]@{
      candidate = $candidate
      nativeVersion = $applied.transaction.validation.native.version
      originalSha256 = $originalHash
      appliedSha256 = $appliedHash
      rollbackSha256 = $rollbackHash
      violations = $evidence.manifest.findings[0].violations
      unconnectedItems = $evidence.manifest.findings[0].unconnectedItems
      readiness = $evidence.manifest.readiness
      freshnessBeforeRollback = $evidence.freshness.state
    } | ConvertTo-Json
  } finally {
    Pop-Location
  }
} catch {
  $primaryFailure = $_
} finally {
  try {
    $resolvedTemp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
    $resolvedRun = [IO.Path]::GetFullPath($runRoot)
    if (-not $resolvedRun.StartsWith($resolvedTemp, [StringComparison]::OrdinalIgnoreCase)) {
      throw 'Refusing cleanup outside the system temporary directory'
    }
    if (Test-Path -LiteralPath $resolvedRun) { Remove-Item -LiteralPath $resolvedRun -Recurse -Force }
  } catch {
    if (-not $primaryFailure) { $primaryFailure = $_ }
  }
}
if ($primaryFailure) { throw $primaryFailure }
```

## Expected evidence boundaries

- `validate` returning exit 2 with `insufficient_evidence` is the expected
  truthful result, not a suppressed failure.
- Native DRC process success does not require zero findings and does not promote
  mutation maturity.
- Evidence is checked while the applied hash is current. After rollback, that
  manifest is correctly stale for the restored source.
- Cleanup is attempted after all outcomes. A cleanup error is reported only if
  it is the first failure; it cannot replace an earlier workflow failure.

## Recovery rules

- If staging or native validation fails before replacement, the source remains
  byte-identical and no rollback is needed.
- If recording fails after replacement, apply attempts automatic recovery from
  the verified backup and reports `error` if that recovery itself fails.
- Normal recovery uses the exact transaction ID returned by apply. Rollback
  refuses to overwrite a source whose applied hash has since changed.
- Backups and transaction records live under the selected project's `.l2b`
  directory. Preserve that directory until rollback is no longer required;
  never commit or share it because records contain local paths.
