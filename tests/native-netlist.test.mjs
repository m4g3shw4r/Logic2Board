import test from "node:test";
import assert from "node:assert/strict";
import {readFile,writeFile,access,mkdtemp,rm} from "node:fs/promises";
import {join,dirname,resolve} from "node:path";
import {tmpdir} from "node:os";
import {exportSnapshotNetlist} from "../packages/kicad-cli-adapter/src/netlist.mjs";
import {loadDesign,analyzeDesign} from "../packages/core/src/service.mjs";
import {readNative} from "../packages/kicad-file-adapter/src/read.mjs";
const cli={executable:"mock-native-cli",version:{normalized:"10.0.3"},support:{status:"primary"}};
const sch=resolve("fixtures/kicad/synthetic/symbol.kicad_sch"),net=resolve("fixtures/kicad/synthetic/pair.net");
test("native export sees only a temporary copy, binds hashes, and removes temporary artifacts",async()=>{
  const bytes=await readFile(sch),source=readNative(bytes.toString(),{sourceId:sch,bytes}).source;
  const original=await readFile(sch);
  let snapshot=null,command=null;
  const result=await exportSnapshotNetlist({schematicBytes:bytes,source,cli,runner:async(_exe,args)=>{
    if(args.includes("--help")) return {ok:true,stdout:"kicadsexpr"};
    command=args;snapshot=args.at(-1);
    assert.notEqual(snapshot,sch);
    assert.deepEqual(await readFile(snapshot),bytes);
    await writeFile(args[args.indexOf("--output")+1],await readFile(net));
    return {ok:true,stdout:""};
  }});
  assert.deepEqual(command.slice(0,5),["sch","export","netlist","--format","kicadsexpr"]);
  assert.equal(result.result.schematic.connectivity.state,"verified");
  assert.equal(result.result.source.nativeToolVersion,"10.0.3");
  assert.equal(result.result.source.derivedFrom[0].sha256,source.sha256);
  assert.ok(!result.result.findings.some(f=>f.code==="unbound_export"));
  assert.deepEqual(await readFile(sch),original);
  await assert.rejects(access(dirname(snapshot)));
});
test("native absence, unsupported help, command failure and malformed output remain unknown",async()=>{
  const bytes=await readFile(sch),source=readNative(bytes.toString(),{sourceId:sch,bytes}).source;
  const absent=await exportSnapshotNetlist({schematicBytes:bytes,source,discover:async()=>({selected:null})});
  assert.equal(absent.result,null);
  for(const failure of ["help","exit","malformed"]) {
    let snapshot=null;
    const result=await exportSnapshotNetlist({schematicBytes:bytes,source,cli,runner:async(_exe,args)=>{
      if(args.includes("--help")) return {ok:true,stdout:failure==="help"?"other":"kicadsexpr"};
      snapshot=args.at(-1);
      if(failure==="exit") return {ok:false,stderr:"native error"};
      await writeFile(args[args.indexOf("--output")+1],"(broken");
      return {ok:true,stdout:""};
    }});
    assert.equal(result.result,null);assert.equal(result.findings[0].state,"unknown");
    if(snapshot) await assert.rejects(access(dirname(snapshot)));
  }
});
test("application merges bound native pin nets without losing schematic identity",async()=>{
  const d=await loadDesign(sch,{nativeNetlist:true,nativeOptions:{cli,runner:async(_exe,args)=>{
    if(args.includes("--help")) return {ok:true,stdout:"kicadsexpr"};
    await writeFile(args[args.indexOf("--output")+1],await readFile(net));return {ok:true,stdout:""};
  }}});
  assert.equal(d.schematic.connectivity.state,"verified");
  assert.equal(d.schematic.symbols[0].pins[0].net.value,"SIGNAL");
  assert.equal(d.schematic.symbols[0].position.value.x,20);
  assert.ok(d.sources.some(s=>s.nativeToolVersion==="10.0.3"));
  assert.ok(!d.findings.some(f=>f.code==="connectivity_unresolved"));
  analyzeDesign(d);
});
test("concurrent source change is stale after native export and does not become fresh parity",async()=>{
  const directory=await mkdtemp(join(tmpdir(),"l2b-stale-")),path=join(directory,"source.kicad_sch");
  try {
    const bytes=await readFile(sch);await writeFile(path,bytes);
    const d=await loadDesign(path,{nativeNetlist:true,nativeOptions:{cli,runner:async(_exe,args)=>{
      if(args.includes("--help")) return {ok:true,stdout:"kicadsexpr"};
      await writeFile(args[args.indexOf("--output")+1],await readFile(net));
      await writeFile(path,bytes.toString()+"\n; concurrent edit\n");return {ok:true,stdout:""};
    }}});
    assert.ok(d.findings.some(f=>f.code==="source_changed" && f.state==="stale"));
    assert.notEqual(analyzeDesign(d).validation.status,"pass");
  } finally {await rm(directory,{recursive:true,force:true});}
});
