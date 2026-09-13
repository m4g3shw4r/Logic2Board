import test from "node:test";
import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { importSpecctraSession } from "../packages/routing-adapter/src/import-specctra.mjs";

test("Specctra session import records disposable KiCad output", async () => {
  const root = await mkdtemp(join(tmpdir(), "l2b-session-"));
  try {
    const board = join(root, "input.kicad_pcb");
    const session = join(root, "route.ses");
    const output = join(root, "output.kicad_pcb");
    await writeFile(board, "board");
    await writeFile(session, "session");
    const result = await importSpecctraSession({
      python: "python",
      board,
      session,
      output,
      root,
      runner: async (_python, args) => {
        const staged = args.at(-1);
        await writeFile(staged, "imported-board");
        await writeFile(staged.replace(/\.kicad_pcb$/, ".kicad_prl"), "temporary");
        await writeFile(staged.replace(/\.kicad_pcb$/, ".kicad_pro"), "temporary");
        return { ok: true, code: 0 };
      }
    });
    assert.equal(result.status, "pass", JSON.stringify(result));
    assert.equal(result.output.bytes, 14);
    assert.match(result.output.hash, /^[a-f0-9]{64}$/);
    assert.match(result.inputs.boardHash, /^[a-f0-9]{64}$/);
    assert.match(result.inputs.sessionHash, /^[a-f0-9]{64}$/);
    assert.deepEqual((await readdir(root)).sort(), ["input.kicad_pcb", "output.kicad_pcb", "route.ses"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Specctra session import refuses output overwrite and escapes", async () => {
  const root = await mkdtemp(join(tmpdir(), "l2b-session-"));
  try {
    const board = join(root, "input.kicad_pcb");
    const session = join(root, "route.ses");
    await writeFile(board, "board");
    await writeFile(session, "session");
    const escaped = await importSpecctraSession({ python: "python", board, session, output: join(root, "..", "output.kicad_pcb"), root });
    assert.equal(escaped.status, "error");
    assert.equal(escaped.findings[0].code, "session_import_error");
    const output = join(root, "output.kicad_pcb");
    await writeFile(output, "existing");
    const existing = await importSpecctraSession({ python: "python", board, session, output, root });
    assert.equal(existing.status, "error");
    assert.equal(existing.findings[0].code, "session_import_error");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("failed session import removes a partial disposable board", async () => {
  const root = await mkdtemp(join(tmpdir(), "l2b-session-"));
  try {
    const board = join(root, "input.kicad_pcb"), session = join(root, "route.ses"), output = join(root, "output.kicad_pcb");
    await writeFile(board, "board");
    await writeFile(session, "session");
    const result = await importSpecctraSession({ python: "python", board, session, output, root, runner: async (_python, args) => {
      await writeFile(args.at(-1), "partial");
      return { ok: false, stderr: "import failed" };
    } });
    assert.equal(result.status, "error");
    await assert.rejects(() => access(output));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("committed session import remains explicit when sidecar cleanup fails", async () => {
  const root = await mkdtemp(join(tmpdir(), "l2b-session-"));
  try {
    const board = join(root, "input.kicad_pcb"), session = join(root, "route.ses"), output = join(root, "output.kicad_pcb");
    await writeFile(board, "board");
    await writeFile(session, "session");
    const result = await importSpecctraSession({
      python: "python",
      board,
      session,
      output,
      root,
      runner: async (_python, args) => {
        const staged = args.at(-1);
        await writeFile(staged, "imported-board");
        await mkdir(staged.replace(/\.kicad_pcb$/, ".kicad_prl"));
        return { ok: true, code: 0 };
      }
    });
    assert.equal(result.status, "pass_with_cleanup_failure", JSON.stringify(result));
    assert.equal(result.output.bytes, 14);
    assert.match(result.output.hash, /^[a-f0-9]{64}$/);
    assert.equal(await readFile(output, "utf8"), "imported-board");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
