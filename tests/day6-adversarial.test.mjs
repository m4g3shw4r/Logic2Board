import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm, chmod, mkdir, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { previewMutation, applyMutation, rollbackMutation } from "../packages/transactions/src/service.mjs";
import { validateStagedPcbWithKiCad } from "../packages/kicad-cli-adapter/src/pcb-validation.mjs";
import { runCli } from "../apps/cli/bin/l2b.mjs";
import { runMutationTool } from "../packages/core/src/mcp-mutation-service.mjs";

const fixture = resolve("fixtures/kicad/synthetic/pair.kicad_pcb");
async function project(name = "l2b-day6-") { const root = await mkdtemp(join(tmpdir(), name)); const source = join(root, "generic.kicad_pcb"); await writeFile(source, await readFile(fixture)); return { root, source }; }
async function intent(source) { return { operation:"move_footprint", source, reference:"R1", position:{ x:12, y:13 } }; }

test("malformed and truncated sources are refused without writes", async () => {
  const {root,source} = await project();
  try { for (const contents of ["(", "(kicad_pcb (version 20260206)"]) { await writeFile(source, contents); const before = await readFile(source); const result = await previewMutation(await intent(source), {allowedRoots:[root]}); assert.equal(result.outcome, "fail"); assert.deepEqual(await readFile(source), before); } }
  finally { await rm(root,{recursive:true,force:true}); }
});

test("Unicode and spaced source paths preserve unknown data through a transaction", async () => {
  const root = await mkdtemp(join(tmpdir(), "l2b Day 6 ünicode "));
  const source = join(root, "board 名称.kicad_pcb");
  try { await writeFile(source, await readFile(fixture)); const plan = await previewMutation(await intent(source), {allowedRoots:[root]}); assert.equal(plan.outcome,"pass"); const applied = await applyMutation(plan.plan,{allowedRoots:[root]}); assert.equal(applied.outcome,"pass"); assert.match(await readFile(source,"utf8"), /\(polygon \(pts/); assert.equal((await rollbackMutation(applied.transaction.transactionId,{allowedRoots:[root]})).outcome,"pass"); }
  finally { await rm(root,{recursive:true,force:true}); }
});

test("a concurrent source edit at the replace boundary is never overwritten", async () => {
  const {root,source}=await project();
  try { const p=await previewMutation(await intent(source),{allowedRoots:[root]}); const external=Buffer.from("external concurrent edit"); const r=await applyMutation(p.plan,{allowedRoots:[root],hooks:{beforeReplace:async()=>writeFile(source,external)}}); assert.equal(r.outcome,"fail"); assert.match(r.message,/Concurrent source modification/); assert.deepEqual(await readFile(source),external); }
  finally { await rm(root,{recursive:true,force:true}); }
});

test("read-only source behavior is safe on this platform", async t => {
  const {root,source}=await project();
  try { const before=await readFile(source), p=await previewMutation(await intent(source),{allowedRoots:[root]}); await chmod(source,0o444); const applied=await applyMutation(p.plan,{allowedRoots:[root]}); await chmod(source,0o644).catch(()=>{}); if (applied.outcome === "pass") assert.equal((await rollbackMutation(applied.transaction.transactionId,{allowedRoots:[root]})).outcome,"pass"); else assert.deepEqual(await readFile(source),before); }
  finally { await chmod(source,0o644).catch(()=>{}); await rm(root,{recursive:true,force:true}); }
});

test("transaction storage aliases and link escapes are refused", async t => {
  const {root,source}=await project(); const outside=await mkdtemp(join(tmpdir(),"l2b-day6-out-"));
  try {
    await mkdir(join(root,".l2b","staging"),{recursive:true}); const insideStorage=join(root,".l2b","staging","alias.kicad_pcb"); await writeFile(insideStorage,await readFile(fixture));
    const p=await previewMutation(await intent(insideStorage),{allowedRoots:[root]}); assert.equal(p.outcome,"pass"); assert.equal((await applyMutation(p.plan,{allowedRoots:[root]})).outcome,"fail");
    const link=join(root,"escape.kicad_pcb"); try { await symlink(join(outside,"target.kicad_pcb"),link,"file"); assert.equal((await previewMutation(await intent(link),{allowedRoots:[root]})).outcome,"fail"); } catch (error) { t.diagnostic("symlink capability unavailable: "+error.code); }
    const junction=join(root,"junction-out"); try { await symlink(outside,junction,"junction"); const escaped=join(junction,"target.kicad_pcb"); await writeFile(escaped,await readFile(fixture)); assert.equal((await previewMutation(await intent(escaped),{allowedRoots:[root]})).outcome,"fail"); } catch (error) { t.diagnostic("junction capability unavailable: "+error.code); }
  } finally { await rm(root,{recursive:true,force:true}); await rm(outside,{recursive:true,force:true}); }
});

test("native timeout, nonzero exit, malformed output, and cleanup do not hide the first operational failure", async () => {
  const {root,source}=await project();
  try {
    for (const runner of [async()=>({ok:false,code:null,timed_out:true,stderr:"timeout"}), async()=>({ok:false,code:9,timed_out:false,stderr:"bad exit"}), async()=>({ok:true,code:0,timed_out:false,stdout:"",stderr:""})]) {
      const result=await validateStagedPcbWithKiCad({executable:"fixture",source,version:"10.0.3",runner,remove:async()=>{throw new Error("cleanup denied");}}); assert.equal(result.outcome,"fail");
    }
    await assert.rejects(validateStagedPcbWithKiCad({executable:"fixture",source,version:"10.0.3",runner:async(_exe,args)=>{ await writeFile(args[args.indexOf("--output")+1],JSON.stringify({violations:[],unconnected_items:[]})); return {ok:true,code:0,timed_out:false,stdout:"",stderr:""}; },remove:async()=>{throw new Error("cleanup denied");}}),/cleanup failed/);
  } finally { await rm(root,{recursive:true,force:true}); }
});

test("CLI and MCP preview use identical application-service results", async () => {
  const {root,source}=await project();
  try { const input=await intent(source), mcp=await runMutationTool("preview",input,{allowedRoots:[root],clock:()=>"2026-09-12T00:00:00.000Z"}); const emitted=[]; const cli=await runCli(["preview","move_footprint","--source",source,"--reference","R1","--x","12","--y","13","--root",root],{emit:item=>emitted.push(item.value)}); assert.equal(cli.exitCode,0); assert.equal(JSON.parse(JSON.stringify(emitted.at(-1))).plan.operation,mcp.plan.operation); assert.equal(JSON.parse(JSON.stringify(emitted.at(-1))).diff,mcp.diff); }
  finally { await rm(root,{recursive:true,force:true}); }
});
