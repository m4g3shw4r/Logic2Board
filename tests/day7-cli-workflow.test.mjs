import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runCli } from "../apps/cli/bin/l2b.mjs";
import { verifyEvidenceFreshness } from "../packages/evidence/src/manifest.mjs";

const fixture = resolve("fixtures/kicad/synthetic/pair.kicad_pcb");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");

async function command(args) {
  const emitted = [];
  const result = await runCli(args, { emit:item => emitted.push(item.value) });
  return { ...result, output:emitted.at(-1) };
}

test("all nine CLI commands execute their documented bounded contracts", async () => {
  const root = await mkdtemp(join(tmpdir(), "l2b-day7-cli-"));
  const source = join(root, "generic.kicad_pcb");
  const original = await readFile(fixture);
  try {
    await writeFile(source, original);

    const doctor = await command(["doctor", "--kicad-cli", join(root, "missing-kicad-cli")]);
    assert.equal(doctor.exitCode, 2);
    assert.equal(doctor.output.command, "doctor");
    assert.equal(doctor.output.selected, null);

    const compatibility = await command(["compatibility"]);
    assert.equal(compatibility.exitCode, 0);
    assert.equal(compatibility.output.command, "compatibility");

    const inspect = await command(["inspect", source]);
    assert.equal(inspect.exitCode, 0);
    assert.equal(inspect.output.command, "inspect");

    const maturity = await command(["maturity", source]);
    assert.equal(maturity.exitCode, 0);
    assert.equal(maturity.output.command, "maturity");
    assert.equal(maturity.output.result.manufacturingReady.value, false);

    const validate = await command(["validate", source]);
    assert.equal(validate.exitCode, 2);
    assert.equal(validate.output.result.status, "insufficient_evidence");

    const preview = await command(["preview", "move_footprint", "--source", source, "--reference", "R1", "--x", "12", "--y", "13", "--root", root]);
    assert.equal(preview.exitCode, 0);
    assert.equal(preview.output.outcome, "pass");

    const applied = await command(["apply", preview.output.planId, "--root", root]);
    assert.equal(applied.exitCode, 0);
    assert.equal(applied.output.outcome, "pass");
    assert.notEqual(sha256(await readFile(source)), sha256(original));

    const evidence = await command(["evidence", applied.output.transaction.transactionId, "--root", root]);
    assert.equal(evidence.exitCode, 0);
    assert.equal(evidence.output.manifest.readiness, "insufficient_evidence");
    assert.deepEqual(verifyEvidenceFreshness(evidence.output.manifest, { currentOutputHash:sha256(await readFile(source)) }), { state:"fresh" });

    const rollback = await command(["rollback", applied.output.transaction.transactionId, "--root", root]);
    assert.equal(rollback.exitCode, 0);
    assert.equal(rollback.output.restoredHash, sha256(original));
    assert.deepEqual(await readFile(source), original);
  } finally {
    await rm(root, { recursive:true, force:true });
  }
});

test("progress mode emits live local stages before the command result", async () => {
  const emitted = [];
  const result = await runCli(["compatibility", "--progress"], { emit:item => emitted.push(item) });
  assert.equal(result.exitCode, 0);
  const progressEvents = emitted.filter(item => item.type === "progress");
  assert.deepEqual(progressEvents.map(item => item.value.stage), ["started", "discovering_kicad", "completed"]);
  assert.equal(emitted.at(-1).type, "json");
});
