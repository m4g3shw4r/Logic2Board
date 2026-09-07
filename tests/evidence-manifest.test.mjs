import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { previewMutation, applyMutation, rollbackMutation } from "../packages/transactions/src/service.mjs";
import { emitTransactionEvidence, verifyEvidenceFreshness } from "../packages/evidence/src/manifest.mjs";

const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const fixture = resolve("fixtures/kicad/synthetic/pair.kicad_pcb");

test("evidence manifest binds native findings, diff, rollback reference, and output hash", async () => {
  const root = await mkdtemp(join(tmpdir(), "l2b-evidence-")), source = join(root, "generic.kicad_pcb");
  try {
    await writeFile(source, await readFile(fixture));
    const preview = await previewMutation({ operation:"move_footprint", source, reference:"R1", position:{x:12,y:13} }, { allowedRoots:[root], clock:()=>"2026-09-11T00:00:00.000Z" });
    const applied = await applyMutation(preview.plan, { allowedRoots:[root], nativeValidate:async () => ({ outcome:"pass", executable:"fixture-kicad-cli", version:"10.0.3", command:["fixture-kicad-cli","pcb","drc","<staged-board>"], exitCode:0, report:{kicadVersion:"10.0.3",violations:3,unconnectedItems:1} }) });
    const emitted = await emitTransactionEvidence(applied.transaction.transactionId, { allowedRoots:[root], clock:()=>"2026-09-11T01:00:00.000Z" });
    assert.equal(emitted.outcome, "pass");
    assert.equal(emitted.manifest.readiness, "insufficient_evidence");
    assert.deepEqual(emitted.manifest.findings, [{kind:"native_pcb_drc",violations:3,unconnectedItems:1,reportVersion:"10.0.3"}]);
    assert.equal(emitted.manifest.diff[0].reference, "R1");
    assert.equal(emitted.manifest.rollback.transactionId, applied.transaction.transactionId);
    assert.equal(verifyEvidenceFreshness(emitted.manifest, { currentOutputHash:digest(await readFile(source)) }).state, "fresh");
    assert.equal(verifyEvidenceFreshness({ ...emitted.manifest, waivers:["invented"] }, { currentOutputHash:digest(await readFile(source)) }).state, "invalid");
    await writeFile(source, "changed after evidence");
    assert.equal(verifyEvidenceFreshness(emitted.manifest, { currentOutputHash:digest(await readFile(source)) }).state, "stale");
  } finally { await rm(root, { recursive:true, force:true }); }
});

test("evidence refuses stale outputs", async () => {
  const root = await mkdtemp(join(tmpdir(), "l2b-evidence-stale-")), source = join(root, "generic.kicad_pcb");
  try {
    await writeFile(source, await readFile(fixture));
    const preview = await previewMutation({ operation:"move_footprint", source, reference:"R1", position:{x:12,y:13} }, { allowedRoots:[root] });
    const applied = await applyMutation(preview.plan, { allowedRoots:[root] });
    await writeFile(source, "changed after apply");
    await assert.rejects(emitTransactionEvidence(applied.transaction.transactionId, { allowedRoots:[root] }), /stale/);
  } finally { await rm(root, { recursive:true, force:true }); }
});

test("synthetic Day 5 workflow previews, applies, evidences, and rolls back exactly", async () => {
  const root = await mkdtemp(join(tmpdir(), "l2b-evidence-workflow-")), source = join(root, "generic.kicad_pcb");
  try {
    const original = await readFile(fixture); await writeFile(source, original);
    const preview = await previewMutation({ operation:"move_footprint", source, reference:"R1", position:{x:12,y:13} }, { allowedRoots:[root] });
    const applied = await applyMutation(preview.planId, { allowedRoots:[root] });
    const evidence = await emitTransactionEvidence(applied.transaction.transactionId, { allowedRoots:[root] });
    const rollback = await rollbackMutation(applied.transaction.transactionId, { allowedRoots:[root] });
    assert.equal(evidence.outcome, "pass");
    assert.equal(rollback.outcome, "pass");
    assert.deepEqual(await readFile(source), original);
    assert.equal(verifyEvidenceFreshness(evidence.manifest, { currentOutputHash:digest(await readFile(source)) }).state, "stale");
  } finally { await rm(root, { recursive:true, force:true }); }
});
