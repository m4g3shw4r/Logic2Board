import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {observation as o,aggregateState,evidenceFreshness} from "../packages/project-model/src/model.mjs";
import {assertDesign} from "../packages/project-model/src/validate.mjs";
import {readNative} from "../packages/kicad-file-adapter/src/read.mjs";
import {analyzeDesign} from "../packages/core/src/service.mjs";
import {reconcile} from "../packages/core/src/reconcile.mjs";
import {pairedDesign} from "../fixtures/ir/design.mjs";
import {exportSnapshotNetlist} from "../packages/kicad-cli-adapter/src/netlist.mjs";
test("IR schema rejects malformed observed values and missing pad fields",()=>{
  const d=pairedDesign();d.board.footprints[0].reference=o(123);assert.throws(()=>assertDesign(d));
  const p=pairedDesign();delete p.board.footprints[0].pads[0].pinType;assert.throws(()=>assertDesign(p));
});
test("schematic revision adapters preserve conservative pin extraction",async()=>{
  const source=await readFile("fixtures/kicad/synthetic/symbol.kicad_sch","utf8");
  for(const revision of ["20211123","20230121","20231120","20250114","20260306"]) {
    const result=readNative(source.replace("20260306",revision));
    assert.equal(result.schematic.symbols[0].pins.length,2);
    assert.equal(result.schematic.connectivity.state,"unknown");
    assert.equal(result.source.formatVersion,revision);
  }
});
test("maturity states aggregate conservatively and incomplete evidence is not fresh",()=>{
  for(const state of ["provisional","unknown","stale","conflicting","blocked"]) assert.equal(aggregateState(["verified",state]),state);
  assert.equal(evidenceFreshness({sourceHashes:{a:"a".repeat(64)}},[{id:"a",sha256:"a".repeat(64)},{id:"b",sha256:"b".repeat(64)}]).state,"unknown");
});
test("design progress stages remain distinct from manufacturing readiness",()=>{
  const d=pairedDesign();
  assert.equal(analyzeDesign(d).maturity.designProgress.value,"placement_in_progress");
  d.board.footprints[0].position=o(null);
  assert.equal(analyzeDesign(d).maturity.designProgress.value,"footprints_imported");
  d.board=null;
  assert.equal(analyzeDesign(d).maturity.designProgress.value,"schematic_only");
  assert.equal(analyzeDesign(d).maturity.manufacturingReady.state,"blocked");
});
test("net inventories and stale source findings affect reconciliation",()=>{
  const d=pairedDesign();d.board.nets[0].name=o("OTHER");
  assert.ok(reconcile(d).findings.some(f=>f.code==="missing_board_net"));
  assert.ok(reconcile(d).findings.some(f=>f.code==="unmatched_board_net"));
  const stale=pairedDesign();stale.findings.push({code:"source_changed",state:"stale",severity:"warning",message:"Changed source",action:"Retry",entities:[],provenance:[]});
  assert.equal(reconcile(stale).state,"stale");
  assert.equal(reconcile(stale).status,"insufficient_evidence");
});
test("unknown rectangle parameters cannot produce a closed-outline claim",()=>{
  const result=readNative('(kicad_pcb (version 20260206) (layers (0 "F.Cu" signal) (44 "Edge.Cuts" user)) (gr_rect (start 0 0) (end 10 10) (layer "Edge.Cuts") (future_shape yes)))');
  const d=pairedDesign();d.board=result.board;d.sources=[result.source];d.findings=result.findings;
  assert.equal(analyzeDesign(d).inspection.outline.validity.state,"unknown");
});
test("native snapshot refuses text variables before executing any CLI",async()=>{
  let called=false;
  const result=await exportSnapshotNetlist({schematicBytes:Buffer.from('(text "${CONTEXT}")'),source:{id:"generic.kicad_sch"},discover:async()=>{called=true;return {selected:null};}});
  assert.equal(called,false);assert.equal(result.result,null);assert.match(result.findings[0].message,/Text variables/);
});
