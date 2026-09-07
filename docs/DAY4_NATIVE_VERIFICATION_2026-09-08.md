# Day 4 native KiCad verification follow-up

## Outcome

`insufficient_evidence` for native-verified `move_footprint` support. This is a product-neutral, disposable-copy run of `fixtures/kicad/synthetic/pair.kicad_pcb`; no product board, KiCad user configuration, or generated transaction data was retained in the repository.

```json
{
  "kicadCliVersion": "10.0.3",
  "adapter": "kicad-pcb-20260206-move-footprint-v1",
  "pcbFormatRevision": "20260206",
  "operation": "move_footprint",
  "target": { "reference": "R1", "from": [10, 10], "to": [12, 13] },
  "beforeSha256": "5c575dbaabca234093509ca0c0e56eadd1d6c1309c8521ceb1ab8d53687b57fd",
  "committedSha256": "b851754eea0ddf0c574a97a0bdc465b15c37de18864bca5db5c569c8ef265c1e",
  "finalReopenedSha256": "b851754eea0ddf0c574a97a0bdc465b15c37de18864bca5db5c569c8ef265c1e",
  "rollbackSha256": "5c575dbaabca234093509ca0c0e56eadd1d6c1309c8521ceb1ab8d53687b57fd",
  "structuralValidation": "pass",
  "adapterReopen": "pass",
  "rollbackVerification": "pass",
  "native": {
    "executed": true,
    "command": ["kicad-cli", "pcb", "drc", "--format", "json", "--severity-all", "--output", "<staged-report>", "<staged-board>"],
    "outcome": "pass",
    "exitCode": 0,
    "reportVersion": "10.0.3",
    "violations": 3,
    "unconnectedItems": 1
  }
}
```

The splice retained the fixture's unsupported `polygon` construct, exact footprint/pad/net identities, logical pad-to-net assignments, tracks, vias and zones. KiCad DRC nevertheless reported one unconnected item after the position-only move; routes are deliberately outside this operation's scope. Therefore the run does not establish physical connectivity preservation or general KiCad writing support.

The full plan ID and transaction ID are runtime artifacts containing the disposable fixture path. They were used exactly for apply and rollback, respectively, but are deliberately not committed. The user-facing run report retains them; no plan, backup, transaction record, DRC report, fixture copy, or KiCad project-local settings file is versioned.

## Remaining unsupported cases

- Footprint moves that require tracks, vias, zones, or other copper to follow.
- Connectivity-preserving routed-board editing and DRC-clean mutations.
- General PCB serialization, arbitrary footprint edits, and all other format revisions.
- Any claim of manufacturing readiness from this synthetic fixture.
