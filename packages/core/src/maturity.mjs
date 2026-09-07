import { aggregateState, observation as obs, finding, DESIGN_STAGES } from "../../project-model/src/model.mjs";
export function classifyMaturity(design, reconciliation, inspection) {
  const findings = [...design.findings,...reconciliation.findings,...inspection.findings];
  const symbols = design.schematic?.symbols.length ?? 0, footprints = design.board?.footprints.length ?? 0;
  let stage = symbols ? "schematic_only" : null;
  if (symbols && footprints && reconciliation.status !== "fail" && reconciliation.matches.length) {
    stage = "footprints_imported";
    if (inspection.placement.positionRecorded) stage = "placement_in_progress";
    if (design.board.tracks.length + design.board.vias.length > 0) stage = "routing_in_progress";
  }
  findings.push(finding("native_checks_not_run","unknown","Structural validation does not run ERC/DRC or prove connectivity closure","Run hash-bound native ERC/DRC and unconnected-item checks through a verified adapter."));
  findings.push(finding("readiness_unproven","blocked","Electrical closure and fabrication readiness are not established by Day 3 inspection","Supply fresh native checks, rule/profile evidence, completed placement and required reviews."));
  return {state:aggregateState(findings.filter(f=>f.code!=="readiness_unproven").map(f=>f.state)), designProgress:obs(stage,stage?"provisional":"unknown"), stages:DESIGN_STAGES, manufacturingReady:obs(false,"blocked"), findings};
}
