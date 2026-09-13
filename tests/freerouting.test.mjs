import test from "node:test";
import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FREEROUTING_IMPORT_CAPABILITY, routeWithFreerouting } from "../packages/routing-adapter/src/freerouting.mjs";

test("Freerouting session import remains explicitly unsupported", () => {
  assert.equal(FREEROUTING_IMPORT_CAPABILITY.status, "unsupported");
  assert.match(FREEROUTING_IMPORT_CAPABILITY.reason, /does not import Specctra session files/);
});

test("bounded Freerouting adapter records disposable session output", async () => {
  const root = await mkdtemp(join(tmpdir(), "l2b-routing-"));
  try {
    const design = join(root, "pair.dsn");
    const jar = join(root, "freerouting.jar");
    const output = join(root, "pair.ses");
    await writeFile(design, "(pcb pair)");
    await writeFile(jar, "jar");
    const result = await routeWithFreerouting({
      java: "java",
      jar,
      design,
      output,
      root,
      runner: async (_java, args) => {
        await writeFile(args[args.indexOf("-do") + 1], "(session pair)");
        return { ok: true, code: 0, stdout: "final score: 999.99 (0 unrouted and 0 violations)" };
      }
    });
    assert.equal(result.status, "pass", JSON.stringify(result));
    assert.equal(result.output.bytes, 14);
    assert.match(result.output.hash, /^[a-f0-9]{64}$/);
    assert.deepEqual(result.output.routing, { score: 999.99, unrouted: 0, violations: 0 });
    assert.match(result.inputs.designHash, /^[a-f0-9]{64}$/);
    assert.match(result.inputs.jarHash, /^[a-f0-9]{64}$/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("routing output escapes and existing outputs are refused", async () => {
  const root = await mkdtemp(join(tmpdir(), "l2b-routing-"));
  try {
    const design = join(root, "pair.dsn");
    const jar = join(root, "freerouting.jar");
    await writeFile(design, "design");
    await writeFile(jar, "jar");
    const escaped = await routeWithFreerouting({ java: "java", jar, design, output: join(root, "..", "pair.ses"), root, runner: async () => ({ ok: true }) });
    assert.equal(escaped.status, "error");
    assert.equal(escaped.findings[0].code, "routing_error");
    const output = join(root, "pair.ses");
    await writeFile(output, "existing");
    const existing = await routeWithFreerouting({ java: "java", jar, design, output, root, runner: async () => ({ ok: true }) });
    assert.equal(existing.status, "error");
    assert.equal(existing.findings[0].code, "routing_error");
    assert.equal(await readFile(output, "utf8"), "existing");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("failed routing removes a partial disposable session", async () => {
  const root = await mkdtemp(join(tmpdir(), "l2b-routing-"));
  try {
    const design = join(root, "pair.dsn"), jar = join(root, "freerouting.jar"), output = join(root, "pair.ses");
    await writeFile(design, "design");
    await writeFile(jar, "jar");
    const result = await routeWithFreerouting({ java: "java", jar, design, output, root, runner: async (_java, args) => {
      await writeFile(args[args.indexOf("-do") + 1], "partial");
      return { ok: false, stderr: "router failed" };
    } });
    assert.equal(result.status, "error");
    await assert.rejects(() => access(output));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
