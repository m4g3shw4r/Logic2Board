import test from "node:test";
import assert from "node:assert/strict";
import {readFile, mkdtemp, writeFile, chmod, rm, readdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {parseSExpression,atoms,child} from "../packages/kicad-file-adapter/src/sexpr.mjs";
import {selectFileAdapter} from "../packages/kicad-file-adapter/src/registry.mjs";
import {readNative} from "../packages/kicad-file-adapter/src/read.mjs";
import {observation as o,MATURITY_STATES,evidenceFreshness,createDesign} from "../packages/project-model/src/model.mjs";
import {assertDesign} from "../packages/project-model/src/validate.mjs";
import {reconcile} from "../packages/core/src/reconcile.mjs";
import {inspectOutline} from "../packages/core/src/inspect-board.mjs";
import {loadDesign,analyzeDesign,runReadCommand} from "../packages/core/src/service.mjs";
import {pairedDesign} from "../fixtures/ir/design.mjs";
const fixture=p=>resolve("fixtures/kicad",p);
const codes=r=>r.findings.map(f=>f.code);
const hash=b=>createHash("sha256").update(b).digest("hex");

test("bounded tokenizer handles strings and comments without executing them",()=>{
  const root=parseSExpression('(root ; ignored\n (text "a (b) \\"quoted\\" \\\\ path"))');
  assert.equal(atoms(child(root,"text"))[0],'a (b) "quoted" \\ path');
  for(const text of ["",")","(root","(root) (extra)",'(root "bad)',"(())",'(root "bad\\q")']) assert.throws(()=>parseSExpression(text),SyntaxError);
  assert.throws(()=>parseSExpression("(a (b (c)))",{maxDepth:2}),/Depth/);
  assert.throws(()=>parseSExpression("(a b c)",{maxNodes:2}),/Node/);
  assert.throws(()=>parseSExpression("(root)",{maxChars:2}),/size/);
});
test("format adapter selection is exact, independent of installation generation",()=>{
  for(const [v,g] of Object.entries({"20211014":6,"20221018":7,"20240108":8,"20241229":9,"20260206":10})) {
    const a=selectFileAdapter("kicad_pcb",v);
    assert.equal(a.formatGeneration,g);assert.equal(a.capabilities.write,false);
    assert.equal(a.status,"provisional");
  }
  for(const v of ["20260207","99999999","20171130",null]) assert.equal(selectFileAdapter("kicad_pcb",v),null);
  assert.equal(selectFileAdapter("kicad_sch","20260306").formatGeneration,10);
  assert.equal(selectFileAdapter("export","E").formatGeneration,null);
});
test("all evidence maturity states and strict version boundary",()=>{
  assert.equal(MATURITY_STATES.length,6);
  for(const state of MATURITY_STATES) assert.equal(o(null,state).state,state);
  assert.throws(()=>o(null,"ready"),TypeError);
  assertDesign(pairedDesign());
  const d=pairedDesign();d.irVersion="99.0.0";assert.throws(()=>assertDesign(d),/version/);
  const bad=pairedDesign();bad.board.footprints[0].position=o({x:Infinity,y:0});assert.throws(()=>assertDesign(bad),/Nonfinite/);
});
test("hash-bound evidence cannot be fresh after a change",()=>{
  const sources=[{id:"a",sha256:"a".repeat(64)}];
  assert.equal(evidenceFreshness(null,sources).state,"unknown");
  assert.equal(evidenceFreshness({sourceHashes:{a:"a".repeat(64)}},sources).state,"verified");
  assert.equal(evidenceFreshness({sourceHashes:{a:"b".repeat(64)}},sources).state,"stale");
  assert.equal(evidenceFreshness({sourceHashes:{missing:"a".repeat(64)}},sources).state,"stale");
});
test("original empty fixture remains zero population and records actual file revision",async()=>{
  const d=await loadDesign(fixture("v10/empty-board.kicad_pcb")),r=analyzeDesign(d);
  assert.equal(d.sources[0].formatVersion,"20240108");
  assert.equal(d.sources[0].adapter.formatGeneration,8);
  assert.equal(d.sources[0].nativeToolVersion,null);
  for(const k of ["footprints","pads","nets","tracks","vias","zones"]) assert.equal(r.inspection.counts[k].value,0);
  assert.equal(r.inspection.counts.layers.value,5);
  assert.equal(r.inspection.outline.closure.value,"absent");
  assert.equal(r.maturity.manufacturingReady.value,false);
  assert.ok(codes(r.maturity).includes("empty_board"));
});
test("closed outline plus fabricated zero DRC evidence never makes an empty board ready",async()=>{
  const d=await loadDesign(fixture("v10/outline-only-board.kicad_pcb"));
  d.nativeEvidence={drc:{violations:0}};
  const r=analyzeDesign(d);
  assert.equal(r.inspection.outline.closure.value,"closed");
  assert.equal(r.inspection.outline.validity.value,true);
  assert.equal(r.maturity.designProgress.value,null);
  assert.equal(r.maturity.manufacturingReady.state,"blocked");
  assert.equal(r.validation.status,"fail");
});
test("native netlist and KiCad 10 PCB normalize pin parity, counts and name-only nets",async()=>{
  const d=await loadDesign(fixture("synthetic/pair.net"));
  assertDesign(d);
  const r=analyzeDesign(d);
  assert.equal(d.board.nets.length,2);
  assert.deepEqual(d.board.nets.map(n=>n.name.value).sort(),["RETURN","SIGNAL"]);
  assert.equal(d.schematic.symbols[0].pins.length,2);
  assert.equal(d.schematic.symbols[0].pins[0].net.value,"SIGNAL");
  assert.equal(r.reconciliation.matches.length,1);
  assert.equal(r.reconciliation.status,"insufficient_evidence");
  assert.equal(r.reconciliation.state,"provisional");
  assert.equal(r.inspection.counts.tracks.value,1);
  assert.equal(r.inspection.counts.vias.value,1);
  assert.equal(r.inspection.counts.zones.value,1);
  assert.equal(r.inspection.outline.closure.value,"closed");
  assert.ok(d.board.unknown.some(u=>u.token==="polygon"));
});
test("native schematic resolves embedded pins but does not guess connectivity",async()=>{
  const d=await loadDesign(fixture("synthetic/symbol.kicad_sch"));
  assert.equal(d.schematic.symbols[0].reference.value,"R1");
  assert.equal(d.schematic.symbols[0].pins.length,2);
  assert.equal(d.schematic.connectivity.state,"unknown");
  assert.equal(d.schematic.symbols[0].pins[0].net.value,null);
  assert.ok(codes(d).includes("connectivity_unresolved"));
});
test("older PCB code/name net adapters resolve semantic names",()=>{
  for(const v of ["20211014","20221018","20240108","20241229"]) {
    const text='(kicad_pcb (version '+v+') (layers (0 "F.Cu" signal)) (net 7 "SIGNAL") (footprint "Generic:P" (layer "F.Cu") (property "Reference" "J1") (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu") (net 7 "SIGNAL"))))';
    const result=readNative(text);
    assert.equal(result.board.footprints[0].pads[0].net.value,"SIGNAL");
  }
});
test("malformed and unknown revisions fail explicitly",()=>{
  const unknown=readNative("(kicad_pcb (version 99999999))");
  assert.equal(unknown.board,null);assert.ok(codes(unknown).includes("unsupported_format"));
  assert.throws(()=>readNative("(kicad_pcb (version 20240108) (version 20260206))"),/Exactly one/);
  const malformed=readNative('(kicad_pcb (version 20240108) (layers (0 "F.Cu" signal)) (segment (start bad 0) (end 2 2) (width 0.2) (layer "F.Cu")) (future_geometry (opaque yes)))');
  assert.ok(codes(malformed).includes("invalid_coordinate"));
  assert.equal(malformed.board.unknown[0].token,"future_geometry");
  assert.equal(malformed.board.tracks[0].start.value,null);
});
test("reconciliation reports actionable missing, duplicate, value and footprint mismatches",()=>{
  const d=pairedDesign();assert.equal(reconcile(d).status,"pass");
  d.board.footprints[0].libraryId=o("Generic:Other");
  d.board.footprints[0].value=o("2k");
  let r=reconcile(d);
  assert.ok(codes(r).includes("footprint_mismatch"));assert.ok(codes(r).includes("value_mismatch"));
  d.board.footprints.push(structuredClone(d.board.footprints[0]));assert.ok(codes(reconcile(d)).includes("duplicate_reference"));
  d.board.footprints=[];assert.ok(codes(reconcile(d)).includes("missing_footprint"));
  const missing=pairedDesign();missing.schematic.symbols[0].reference=o("R?");
  assert.ok(codes(reconcile(missing)).includes("missing_reference"));
  assert.ok(reconcile(missing).findings.every(f=>f.action.length>0 && Array.isArray(f.entities)));
});
test("multi-unit symbols reconcile once, duplicate units remain conflicts",()=>{
  const d=pairedDesign(), other=structuredClone(d.schematic.symbols[0]);
  other.id="symbol-2";other.unit=o(2);d.schematic.symbols.push(other);
  assert.equal(reconcile(d).matches.length,1);
  assert.ok(!codes(reconcile(d)).includes("duplicate_reference"));
  other.unit=o(1);assert.ok(codes(reconcile(d)).includes("duplicate_reference"));
});
test("net mismatches, missing and unmatched pads, repeated pad numbers",()=>{
  const d=pairedDesign();
  const extra=structuredClone(d.board.footprints[0].pads[0]);extra.id="extra";
  d.board.footprints[0].pads.push(extra);
  assert.equal(reconcile(d).status,"pass");
  extra.net=o("OTHER");
  assert.ok(codes(reconcile(d)).includes("net_mismatch"));
  d.board.footprints[0].pads=d.board.footprints[0].pads.filter(p=>p.number.value!=="2");
  extra.number=o("3");
  const r=reconcile(d);assert.ok(codes(r).includes("missing_pad"));assert.ok(codes(r).includes("unmatched_pad"));
});
test("unknown connectivity stays unknown, missing position is not inferred from origin",()=>{
  const d=pairedDesign();
  d.schematic.symbols[0].pins[0].net=o(null);
  d.board.footprints[0].position=o({x:0,y:0,rotation:null});
  assert.ok(!codes(reconcile(d)).includes("unplaced_footprint"));
  assert.ok(codes(reconcile(d)).includes("unknown_net_parity"));
  d.board.footprints[0].placement=o("unplaced");
  assert.ok(codes(reconcile(d)).includes("unplaced_footprint"));
});
test("board-only and excluded schematic items honor explicit intent",()=>{
  const d=pairedDesign();d.schematic.symbols=[];
  d.board.footprints[0].attributes=o(["board_only"]);
  assert.ok(!codes(reconcile(d)).includes("unmatched_footprint"));
  const other=pairedDesign();other.schematic.symbols[0].onBoard=o(false);other.board.footprints=[];
  assert.ok(!codes(reconcile(other)).includes("missing_footprint"));
});
test("outline inspection distinguishes closed, open, intersecting, zero-size and unsupported",()=>{
  const b=pairedDesign().board;
  assert.equal(inspectOutline(b).validity.value,true);
  const line=(a,c)=>({...structuredClone(b.outline[0]),kind:"line",start:o(a),end:o(c)});
  b.outline=[line({x:0,y:0},{x:2,y:0})];assert.equal(inspectOutline(b).closure.value,"open");
  b.outline=[line({x:0,y:0},{x:2,y:2}),line({x:2,y:2},{x:0,y:2}),line({x:0,y:2},{x:2,y:0}),line({x:2,y:0},{x:0,y:0})];
  assert.equal(inspectOutline(b).validity.value,false);
  b.outline=[line({x:0,y:0},{x:0,y:0})];assert.equal(inspectOutline(b).validity.value,false);
  b.outline[0].kind="arc";assert.equal(inspectOutline(b).validity.state,"unknown");
  b.outlineComplete=false;assert.equal(inspectOutline(b).closure.value,null);
});
test("structural checks reject impossible via geometry and undeclared layers",()=>{
  const d=pairedDesign();
  d.board.vias.push({id:"v",provenance:[],position:o({x:0,y:0}),size:o(0.3),drill:o(0.5),layers:o(["Missing.Cu"]),net:o("SIGNAL"),ruleMetadata:o(null)});
  const r=analyzeDesign(d);
  assert.ok(codes(r.validation).includes("invalid_geometry"));assert.ok(codes(r.validation).includes("undefined_layer"));
});
test("CLI JSON, exit codes, Unicode paths and byte-for-byte read-only behavior",async()=>{
  const directory=await mkdtemp(join(tmpdir(),"l2b-read-"));
  try {
    const file=join(directory,"generic space Ω.kicad_pcb");
    await writeFile(file,await readFile(fixture("v10/outline-only-board.kicad_pcb")));
    await chmod(file,0o444);
    const before=hash(await readFile(file)), entries=await readdir(directory);
    for(const command of ["inspect","maturity","validate"]) {
      const proc=spawnSync(process.execPath,["apps/cli/bin/l2b.mjs",command,file],{encoding:"utf8"});
      assert.equal(JSON.parse(proc.stdout).command,command);
      assert.equal(proc.status,command==="validate"?1:0);
    }
    assert.equal(hash(await readFile(file)),before);
    assert.deepEqual(await readdir(directory),entries);
    const invalid=await runReadCommand("inspect",join(directory,"absent.kicad_pcb"));
    assert.equal(invalid.exitCode,2);assert.equal(invalid.output.status,"error");
  } finally {
    await chmod(join(directory,"generic space Ω.kicad_pcb"),0o644).catch(()=>{});
    await rm(directory,{recursive:true,force:true});
  }
});
test("ambiguous directories, invalid UTF-8 and malformed project JSON fail honestly",async()=>{
  const directory=await mkdtemp(join(tmpdir(),"l2b-malformed-"));
  try {
    await writeFile(join(directory,"a.kicad_pcb"),"(");
    await writeFile(join(directory,"b.kicad_pcb"),"(");
    assert.ok(codes(await loadDesign(directory)).includes("ambiguous_project"));
    assert.ok(codes(await loadDesign(join(directory,"a.kicad_pcb"))).includes("input_error"));
    await writeFile(join(directory,"a.kicad_pcb"),Buffer.from([0xff]));
    assert.ok(codes(await loadDesign(join(directory,"a.kicad_pcb"))).includes("input_error"));
    await writeFile(join(directory,"settings.kicad_pro"),"{");
    assert.ok(codes(await loadDesign(join(directory,"settings.kicad_pro"))).includes("input_error"));
  } finally {await rm(directory,{recursive:true,force:true});}
});
test("CLI compatibility output and doctor missing executable behavior remain intact",()=>{
  const c=spawnSync(process.execPath,["apps/cli/bin/l2b.mjs","compatibility"],{encoding:"utf8"});
  assert.equal(c.status,0);assert.equal(JSON.parse(c.stdout).generations["6"],"experimental inspection only");
  const d=spawnSync(process.execPath,["apps/cli/bin/l2b.mjs","doctor","--kicad-cli","not-an-installed-executable"],{encoding:"utf8"});
  assert.equal(d.status,2);assert.equal(JSON.parse(d.stdout).selected,null);
  const missing=spawnSync(process.execPath,["apps/cli/bin/l2b.mjs","inspect"],{encoding:"utf8"});
  assert.equal(missing.status,2);assert.equal(JSON.parse(missing.stdout).status,"error");
});
