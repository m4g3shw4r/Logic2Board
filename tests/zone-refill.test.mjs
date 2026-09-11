import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, parse } from "node:path";
import { refillZones } from "../packages/kicad-cli-adapter/src/zone-refill.mjs";

test("saved refill records hashes, native findings and removes temporary files", async () => {
  const root = await mkdtemp(join(tmpdir(), "l2b-refill-"));
  try {
    const candidate = join(root, "candidate.kicad_pcb");
    await writeFile(candidate, "before");
    const result = await refillZones({ executable: "kicad-cli", candidate, root, runner: async (_executable, args) => {
      const report = args[args.indexOf("--output") + 1];
      await writeFile(report, JSON.stringify({ kicad_version: "10.0.3", violations: [], unconnected_items: [] }));
      await writeFile(args.at(-1), "after-filled");
      await writeFile(join(root, `${parse(args.at(-1)).name}.kicad_prl`), "temporary");
      return { ok: true, code: 0, stdout: "", stderr: "" };
    } });
    assert.equal(result.status, "pass");
    assert.notEqual(result.beforeHash, result.afterHash);
    assert.deepEqual(result.report, { kicadVersion: "10.0.3", violations: 0, unconnectedItems: 0 });
    assert.deepEqual((await readdir(root)).sort(), ["candidate.kicad_pcb"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("successful execution without changed candidate bytes is rejected", async () => {
  const root = await mkdtemp(join(tmpdir(), "l2b-refill-"));
  try {
    const candidate = join(root, "candidate.kicad_pcb");
    await writeFile(candidate, "unchanged");
    const result = await refillZones({ executable: "kicad-cli", candidate, root, runner: async (_executable, args) => {
      await writeFile(args[args.indexOf("--output") + 1], JSON.stringify({ violations: [], unconnected_items: [] }));
      return { ok: true, code: 0 };
    } });
    assert.equal(result.status, "error");
    assert.equal(result.findings[0].code, "fill_not_saved");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("native failure and malformed report remain explicit errors", async () => {
  const root = await mkdtemp(join(tmpdir(), "l2b-refill-"));
  try {
    const candidate = join(root, "candidate.kicad_pcb");
    await writeFile(candidate, "before");
    const failed = await refillZones({ executable: "kicad-cli", candidate, root, runner: async () => ({ ok: false, stderr: "unsupported --save-board" }) });
    assert.equal(failed.status, "error");
    assert.equal(failed.findings[0].code, "refill_failed");
    const malformed = await refillZones({ executable: "kicad-cli", candidate, root, runner: async (_executable, args) => {
      await writeFile(args[args.indexOf("--output") + 1], "not-json");
      return { ok: true, code: 0 };
    } });
    assert.equal(malformed.status, "error");
    assert.equal(malformed.findings[0].code, "report_invalid");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("candidate changes after staging are rejected without overwrite", async () => {
  const root = await mkdtemp(join(tmpdir(), "l2b-refill-"));
  try {
    const candidate = join(root, "candidate.kicad_pcb");
    await writeFile(candidate, "before");
    const result = await refillZones({ executable: "kicad-cli", candidate, root, runner: async (_executable, args) => {
      await writeFile(args[args.indexOf("--output") + 1], JSON.stringify({ violations: [], unconnected_items: [] }));
      await writeFile(candidate, "concurrent-change");
      await writeFile(args.at(-1), "filled");
      return { ok: true, code: 0 };
    } });
    assert.equal(result.status, "error");
    assert.equal(result.findings[0].code, "refill_error");
    assert.equal(await readFile(candidate, "utf8"), "concurrent-change");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("dead refill lock owners are recovered", async () => {
  const root = await mkdtemp(join(tmpdir(), "l2b-refill-"));
  try {
    const candidate = join(root, "candidate.kicad_pcb");
    await writeFile(candidate, "before");
    await writeFile(join(root, ".candidate.l2b-refill.lock"), JSON.stringify({ candidate, pid: 999999, startedAt: new Date().toISOString() }));
    const result = await refillZones({ executable: "kicad-cli", candidate, root, runner: async (_executable, args) => {
      await writeFile(args[args.indexOf("--output") + 1], JSON.stringify({ violations: [], unconnected_items: [] }));
      await writeFile(args.at(-1), "filled");
      return { ok: true, code: 0 };
    } });
    assert.equal(result.status, "pass");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("lock cleanup cannot remove a replacement owner's lock", async () => {
  const root = await mkdtemp(join(tmpdir(), "l2b-refill-"));
  try {
    const candidate = join(root, "candidate.kicad_pcb");
    const lock = join(root, ".candidate.l2b-refill.lock");
    await writeFile(candidate, "before");
    const result = await refillZones({ executable: "kicad-cli", candidate, root, runner: async (_executable, args) => {
      await writeFile(args[args.indexOf("--output") + 1], JSON.stringify({ violations: [], unconnected_items: [] }));
      await writeFile(args.at(-1), "filled");
      await writeFile(lock, JSON.stringify({ candidate, pid: process.pid, token: "replacement-owner" }));
      return { ok: true, code: 0 };
    } });
    assert.equal(result.status, "pass");
    assert.equal(JSON.parse(await readFile(lock, "utf8")).token, "replacement-owner");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("committed refill remains explicit when cleanup fails", async () => {
  const root = await mkdtemp(join(tmpdir(), "l2b-refill-"));
  try {
    const candidate = join(root, "candidate.kicad_pcb");
    await writeFile(candidate, "before");
    const result = await refillZones({
      executable: "kicad-cli",
      candidate,
      root,
      remove: async path => {
        if (path.endsWith(".refill.json")) throw new Error("report cleanup unavailable");
        await unlink(path).catch(error => {
          if (error.code !== "ENOENT") throw error;
        });
      },
      runner: async (_executable, args) => {
        await writeFile(args[args.indexOf("--output") + 1], JSON.stringify({ violations: [], unconnected_items: [] }));
        await writeFile(args.at(-1), "filled");
        return { ok: true, code: 0 };
      }
    });
    assert.equal(result.status, "pass_with_cleanup_failure");
    assert.notEqual(result.beforeHash, result.afterHash);
    assert.equal(await readFile(candidate, "utf8"), "filled");
    assert.equal(result.findings[0].code, "cleanup_failed");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
