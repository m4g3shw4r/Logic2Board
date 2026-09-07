import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { validateStagedPcbWithKiCad } from "../packages/kicad-cli-adapter/src/pcb-validation.mjs";

test("staged PCB validation records native DRC execution and removes KiCad by-products", async () => {
  const root=await mkdtemp(join(tmpdir(),"l2b-pcb-drc-")), source=join(root,"generic.kicad_pcb");
  try {
    await writeFile(source,await readFile(resolve("fixtures/kicad/synthetic/pair.kicad_pcb")));
    const result=await validateStagedPcbWithKiCad({executable:"fixture-kicad-cli",source,version:"10.0.3",runner:async (_executable,args)=>{
      const output=args[args.indexOf("--output")+1]; await writeFile(output,JSON.stringify({kicad_version:"10.0.3",violations:[{}],unconnected_items:[]})); await writeFile(join(root,"generic.kicad_prl"),"temporary"); return {ok:true,code:0,stdout:"",stderr:"",timed_out:false};
    }});
    assert.deepEqual(result.report,{kicadVersion:"10.0.3",violations:1,unconnectedItems:0}); assert.deepEqual((await readdir(root)).sort(),["generic.kicad_pcb"]);
  } finally { await rm(root,{recursive:true,force:true}); }
});
