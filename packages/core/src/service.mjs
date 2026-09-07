import { open, readdir, stat } from "node:fs/promises";
import { resolve, dirname, basename, extname, join } from "node:path";
import { createHash } from "node:crypto";
import { createDesign, finding, aggregateState } from "../../project-model/src/model.mjs";
import { assertDesign } from "../../project-model/src/validate.mjs";
import { exportSnapshotNetlist } from "../../kicad-cli-adapter/src/netlist.mjs";
import { readNative } from "../../kicad-file-adapter/src/read.mjs";
import { validateStructure } from "./structural.mjs";
import { reconcile } from "./reconcile.mjs";
import { inspectBoard } from "./inspect-board.mjs";
import { classifyMaturity } from "./maturity.mjs";

const MAX_BYTES = 16_000_000;
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
async function readBounded(path) {
  const handle = await open(path, "r");
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > MAX_BYTES) throw new Error("Input must be a regular file of at most " + MAX_BYTES + " bytes");
    // Read a bounded buffer, including one byte to detect growth beyond the limit.
    const buffer = Buffer.alloc(Math.min(info.size + 1, MAX_BYTES + 1));
    let used = 0;
    while (used < buffer.length) {
      const { bytesRead } = await handle.read(buffer, used, buffer.length - used, used);
      if (!bytesRead) break;
      used += bytesRead;
    }
    if (used > info.size || used > MAX_BYTES) throw new Error("Source changed during read");
    return buffer.subarray(0, used);
  } finally { await handle.close(); }
}

export async function loadDesign(input, {nativeNetlist = false, nativeOptions = {}} = {}) {
  const design = createDesign(), snapshots = [], inputs = new Map();
  const path = resolve(input), inputInfo = await stat(path);
  let files = [];
  if (inputInfo.isDirectory()) {
    const entries = await readdir(path, { withFileTypes: true });
    const native = entries.filter(e => e.isFile() && [".kicad_sch",".kicad_pcb",".net"].includes(extname(e.name))).map(e => join(path,e.name)).sort();
    const stems = new Set(native.map(f => basename(f,extname(f))));
    if (!native.length || stems.size !== 1 || native.filter(f => [".kicad_sch",".net"].includes(extname(f))).length > 1) {
      design.findings.push(finding("ambiguous_project","blocked","Directory must contain one unambiguous same-stem design pair","Pass the intended schematic, netlist, or PCB file explicitly."));
      return design;
    }
    files = native;
    const pro = entries.find(e => e.isFile() && e.name === [...stems][0] + ".kicad_pro");
    if (pro) files.push(join(path,pro.name));
  } else {
    const extension = extname(path), stem = basename(path, extension);
    if (![".kicad_pcb",".kicad_sch",".net",".kicad_pro"].includes(extension)) {
      design.findings.push(finding("unsupported_input","blocked","Unsupported input extension " + extension,"Supply .kicad_sch, .kicad_pcb, .kicad_pro, .net, or a directory."));
      return design;
    }
    const entries = await readdir(dirname(path));
    files = [path];
    const companion = extension === ".net" || extension === ".kicad_sch" ? [".kicad_pcb"] : extension === ".kicad_pcb" ? [".kicad_sch"] : [".kicad_sch",".kicad_pcb"];
    for (const suffix of companion) if (entries.includes(stem + suffix)) files.push(join(dirname(path),stem + suffix));
    if (extension === ".kicad_pcb" && !files.some(f => extname(f) === ".kicad_sch") && entries.includes(stem + ".net")) files.push(join(dirname(path),stem + ".net"));
    if (extension !== ".kicad_pro" && entries.includes(stem + ".kicad_pro")) files.push(join(dirname(path),stem + ".kicad_pro"));
  }
  for (const file of files) {
    try {
      const bytes = await readBounded(file);
      snapshots.push({file,hash:digest(bytes)}); inputs.set(file,bytes);
      const text = new TextDecoder("utf-8", {fatal:true}).decode(bytes);
      if (extname(file) === ".kicad_pro") {
        const settings = JSON.parse(text);
        if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw new Error("Project settings must be an object");
        design.sources.push({id:file,sha256:digest(bytes),format:"kicad_pro",formatVersion:null,adapter:null,generator:null,generatorVersion:null,nativeToolVersion:null,validationPath:"read-only-json"});
        design.findings.push(finding("project_rules_unsupported","unknown","Project rule inheritance, net classes and text variables are not evaluated","Review native project rules; effective rules require a verified native adapter.",[],[{sourceId:file,start:0,end:text.length}]));
        continue;
      }
      const result = readNative(text,{sourceId:file,bytes});
      design.sources.push(result.source);
      design.findings.push(...result.findings);
      for (const side of ["board","schematic"]) if (result[side]) {
        if (design[side]) design.findings.push(finding("ambiguous_design_side","blocked","Multiple " + side + " inputs","Select exactly one authoritative source per side."));
        else design[side] = result[side];
      }
    } catch (error) {
      if (inputs.has(file) && !design.sources.some(s => s.id === file)) design.sources.push({id:file,sha256:digest(inputs.get(file)),format:"unknown",formatVersion:null,adapter:null,generator:null,generatorVersion:null,nativeToolVersion:null,validationPath:"parse-failed"});
      design.findings.push(finding("input_error","blocked","Cannot read " + basename(file) + ": " + error.message,"Repair malformed input or supply a readable supported file."));
    }
  }
  if (nativeNetlist && design.schematic && design.sources.some(s => s.format === "kicad_sch") && !design.findings.some(f => f.state === "blocked")) {
    const source = design.sources.find(s => s.format === "kicad_sch");
    const projectSource = design.sources.find(s => s.format === "kicad_pro");
    if (design.schematic.hierarchy.length || design.schematic.symbols.some(s => s.instances.length > 1 || s.pinInventory.value !== true)) {
      design.findings.push(finding("native_snapshot_unsupported", "unknown", "Hierarchy or unresolved symbol definitions prevent a bounded flat snapshot export", "Provide a flattened native netlist export from the root project."));
    } else {
      const exported = await exportSnapshotNetlist({schematicBytes:inputs.get(source.id),projectBytes:projectSource?inputs.get(projectSource.id):null,source,projectSource,...nativeOptions});
      design.findings.push(...exported.findings);
      if (exported.result) {
        // Keep native schematic identity, placement, hierarchy and unsupported data.
        const native = exported.result.schematic;
        const unambiguous = design.schematic.symbols.every(s => native.symbols.filter(n => n.reference.value === s.reference.value).length === 1 || s.onBoard.value === false);
        if (!unambiguous) design.findings.push(finding("native_identity_unresolved", "unknown", "Native export identity does not uniquely match schematic references", "Resolve instance-specific annotation before accepting exported connectivity."));
        else {
          design.sources.push(exported.result.source);
          design.findings.push(...exported.result.findings);
          design.findings = design.findings.filter(f => f.code !== "connectivity_unresolved");
          design.schematic.nets = native.nets;
          design.schematic.connectivity = native.connectivity;
          for (const symbol of design.schematic.symbols) {
            const resolved = native.symbols.find(n => n.reference.value === symbol.reference.value);
            if (!resolved) continue;
            for (const pin of symbol.pins) {
              const match = resolved.pins.find(p => p.number.value === pin.number.value);
              if (match) pin.net = match.net;
            }
          }
        }
      }
    }
  }
  for (const snapshot of snapshots) {
    try {
      if (digest(await readBounded(snapshot.file)) !== snapshot.hash) design.findings.push(finding("source_changed","stale","Source changed while the design was being read","Retry against an unchanged snapshot.",[],[{sourceId:snapshot.file,start:0,end:0}]));
    } catch {
      design.findings.push(finding("source_changed","stale","Source became unavailable after reading","Retry against an unchanged snapshot."));
    }
  }
  if (!design.board && !design.schematic && !design.findings.some(f => f.state === "blocked")) design.findings.push(finding("missing_design","blocked","No readable schematic or board found","Supply a supported native design."));
  assertDesign(design);
  return design;
}

export function analyzeDesign(design) {
  assertDesign(design);
  design = { ...design, findings: [...design.findings, ...validateStructure(design)] };
  const reconciliation = reconcile(design), inspection = inspectBoard(design.board);
  const maturity = classifyMaturity(design,reconciliation,inspection);
  const findings = [...design.findings,...reconciliation.findings,...inspection.findings,
    finding("native_checks_not_run","unknown","Native ERC/DRC were not executed","Run native checks through a verified adapter; structural success is not readiness.")];
  const state = aggregateState(findings.map(f=>f.state));
  return {inspection,reconciliation,maturity,validation:{
    state, status:findings.some(f=>["blocked","conflicting"].includes(f.state))?"fail":"insufficient_evidence",
    scope:"read-only structure and snapshot parity", nativeChecks:{erc:"not_run",drc:"not_run"}, findings
  }};
}
export async function runReadCommand(command,path) {
  try {
    if (!["inspect","maturity","validate"].includes(command) || !path) throw new Error("A supported command and one input path are required");
    const design = await loadDesign(path,{nativeNetlist:true}), report = analyzeDesign(design);
    const result = command === "inspect" ? {design,inspection:report.inspection,reconciliation:report.reconciliation} : command === "maturity" ? report.maturity : report.validation;
    const fatal = design.findings.some(f=>f.state==="blocked");
    return {output:{tool:"logic2board",command,result},exitCode:fatal?2:command==="validate"?(report.validation.status==="fail"?1:2):0};
  } catch (error) {
    return {output:{tool:"logic2board",command,status:"error",findings:[finding("input_error","blocked",error.message,"Supply a readable supported design path.")]},exitCode:2};
  }
}
