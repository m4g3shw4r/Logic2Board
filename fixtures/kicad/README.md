# KiCad compatibility fixtures

These fixtures are authored for Logic2Board and contain no third-party design content.

`v10/empty-board.kicad_pcb` is a minimal native KiCad 10 board used for non-destructive CLI validation. It intentionally has no components, nets, tracks, zones, or board outline, so it is also the Day 3 zero-population regression input.

Each supported KiCad generation will receive a separately authored native fixture before it is eligible for round-trip mutation. Generations without a native fixture remain read-only and preview-only by policy.
