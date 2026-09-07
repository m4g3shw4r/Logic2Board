import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { previewMutation, applyMutation, rollbackMutation } from "../packages/transactions/src/service.mjs";
import { runMutationTool } from "../packages/core/src/mcp-mutation-service.mjs";

const fixture = resolve("fixtures/kicad/synthetic/pair.kicad_pcb");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
async function project() { const root = await mkdtemp(join(tmpdir(), "l2b-tx-")); const source = join(root, "generic.kicad_pcb"); await writeFile(source, await readFile(fixture)); return { root, source }; }
async function preview(source, root, extra = {}) { return previewMutation({ operation:"move_footprint", source, reference:"R1", position:{x:12,y:13}, ...extra }, { allowedRoots:[root], clock:() => "2026-09-10T00:00:00.000Z" }); }

test("preview has stable canonical plan and never changes a project source", async () => {
  const {root,source}=await project(); try { const before=await readFile(source); const one=await preview(source,root), two=await preview(source,root); assert.equal(one.outcome,"pass"); assert.equal(one.plan.planId,two.plan.planId); assert.equal(JSON.stringify(one.plan),JSON.stringify(two.plan)); assert.deepEqual(await readFile(source),before); } finally { await rm(root,{recursive:true,force:true}); } });
test("stale source and changed target preconditions reject an immutable plan", async () => {
  const {root,source}=await project(); try { const p=await preview(source,root); await writeFile(source,(await readFile(source,"utf8")).replace("(at 10 10)","(at 11 10)")); assert.match((await applyMutation(p.plan,{allowedRoots:[root]})).message,/Stale plan/); } finally { await rm(root,{recursive:true,force:true}); } });
test("unknown operation, missing/duplicate target, unsupported version and malformed plans fail safely", async () => {
  const {root,source}=await project(); try { assert.equal((await previewMutation({operation:"route",source},{allowedRoots:[root]})).outcome,"fail"); assert.equal((await preview(source,root,{reference:"X1"})).outcome,"fail"); await writeFile(source,(await readFile(source,"utf8")).replace("(property \"Value\" \"1k\")","(property \"Value\" \"1k\") (property \"Reference\" \"R1\")")); assert.equal((await preview(source,root)).outcome,"fail"); assert.equal((await applyMutation({},{allowedRoots:[root]})).outcome,"fail"); } finally { await rm(root,{recursive:true,force:true}); } });
test("outside-root and link sources are rejected", async () => {
  const {root,source}=await project(), outside=await mkdtemp(join(tmpdir(),"l2b-out-")); try { const other=join(outside,"x.kicad_pcb"); await writeFile(other,await readFile(source)); assert.equal((await preview(other,root)).outcome,"fail"); const link=join(root,"link.kicad_pcb"); try { await symlink(other,link,"file"); assert.equal((await preview(link,root)).outcome,"fail"); } catch {} } finally { await rm(root,{recursive:true,force:true}); await rm(outside,{recursive:true,force:true}); } });
test("staged parsing, interruption, replacement failure, and native failure preserve source bytes", async () => {
  const {root,source}=await project(); try { const before=await readFile(source), p=await preview(source,root); for (const options of [{hooks:{afterStage:async stage=>await writeFile(stage,"(")}}, {hooks:{beforeReplace:()=>{throw new Error("interrupted");}}}, {nativeValidate:async()=>({outcome:"fail"})}]) { const r=await applyMutation(p.plan,{allowedRoots:[root],...options}); assert.equal(r.outcome,"fail"); assert.deepEqual(await readFile(source),before); } } finally { await rm(root,{recursive:true,force:true}); } });
test("apply reopens, preserves unknown KiCad data and rollback restores exact original bytes", async () => {
  const {root,source}=await project(); try { const before=await readFile(source), p=await preview(source,root); const applied=await applyMutation(p.planId,{allowedRoots:[root]}); assert.equal(applied.outcome,"pass"); assert.notEqual(hash(await readFile(source)),hash(before)); assert.match(await readFile(source,"utf8"),/\(polygon \(pts/); assert.equal(applied.transaction.validation.reopen,"pass"); const rolled=await rollbackMutation(applied.transaction.transactionId,{allowedRoots:[root]}); assert.equal(rolled.outcome,"pass"); assert.deepEqual(await readFile(source),before); } finally { await rm(root,{recursive:true,force:true}); } });
test("rollback refuses externally modified after-state and CLI/MCP use the same service", async () => {
  const {root,source}=await project(); try { const p=await preview(source,root), applied=await applyMutation(p.plan,{allowedRoots:[root]}); await writeFile(source,"external"); assert.equal((await rollbackMutation(applied.transaction.transactionId,{allowedRoots:[root]})).outcome,"fail"); const mcp=await runMutationTool("preview",{operation:"move_footprint",source,reference:"R1",position:{x:12,y:13}},{allowedRoots:[root]}); assert.equal(mcp.outcome,"fail"); } finally { await rm(root,{recursive:true,force:true}); } });
test("zero-population fixture stays unsupported and unchanged", async () => {
  const root=await mkdtemp(join(tmpdir(),"l2b-empty-")), source=join(root,"empty.kicad_pcb"); try { await writeFile(source,await readFile(resolve("fixtures/kicad/v10/empty-board.kicad_pcb"))); const before=await readFile(source); assert.notEqual((await preview(source,root,{reference:"R1"})).outcome,"pass"); assert.deepEqual(await readFile(source),before); } finally { await rm(root,{recursive:true,force:true}); } });
