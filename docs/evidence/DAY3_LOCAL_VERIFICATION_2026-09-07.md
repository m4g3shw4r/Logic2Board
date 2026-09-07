# Day 3 local verification

Date: 2026-09-07. Starting main: `00af115f19c3eabaad0df74b7f805d970510e71c`.

Local runtime: Windows, Node 24.14.1. Native CLI version observed: **10.0.3**. No machine-specific executable path is stored in this report; selection uses `L2B_KICAD_CLI`.

## Native observation

The documented `sch export netlist --help` probe advertised `kicadsexpr`. Export from a private copy of `fixtures/kicad/synthetic/symbol.kicad_sch`, preserving its basename, succeeded. The adapter read the resulting E netlist and recorded:

- pin 1: `/SIGNAL`;
- pin 2: `/RETURN`;
- native tool version: `10.0.3`;
- validation path: `isolated-native-netlist-export`;
- derived-source hashes bound to the original snapshot;
- original source bytes unchanged.

Reproduce with `node scripts/probe-native-read.mjs` after selecting the CLI through the environment. That script additionally checks directory contents and the empty-board manufacturing gate.

No native ERC/DRC, board mutation, placement, routing, component sourcing or manufacturing export was performed.

## Local checks

Observed final local checks: `npm test` passed **40/40** tests; `npm run check` passed for **24** JavaScript modules; `npm run verify:boundary` passed; `node scripts/probe-native-read.mjs` passed with KiCad **10.0.3**. `git diff --check` passed. The GitHub Actions URL is reported with the delivery commit. CI checks the same suites on Node 20 for Ubuntu and Windows; native KiCad is not installed by that workflow.

See [the Day 3 contract and limitation register](../DAY3_DESIGN_INTELLIGENCE.md) for exact inspection coverage. Successful local netlist export is not a full KiCad 10 compatibility claim.
