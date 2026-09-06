import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { inspectCoreBoundary } from "../scripts/verify-boundaries.mjs";

function fixture(files) {
  const root = mkdtempSync(join(tmpdir(), "l2b-boundary-"));
  for (const [path, content] of Object.entries(files)) {
    const destination = join(root, path);
    mkdirSync(join(destination, ".."), { recursive: true });
    writeFileSync(destination, content);
  }
  return root;
}

test("allows generic core content", () => {
  const root = fixture({ "packages/core/index.mjs": "export const name = 'logic2board';" });
  try {
    assert.deepEqual(inspectCoreBoundary(root), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("rejects product terms in core content", () => {
  const root = fixture({ "fixtures/project/example.kicad_pcb": "Voltsense example" });
  try {
    assert.deepEqual(inspectCoreBoundary(root), [{ type: "product_reference", file: "fixtures/project/example.kicad_pcb" }]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("rejects machine-specific paths in core content", () => {
  const pathSeparator = String.fromCharCode(92);
  const machinePath = ["D:", "K1CAD", "bin", "kicad-cli.exe"].join(pathSeparator);
  const root = fixture({ "apps/cli/config.mjs": machinePath });
  try {
    assert.deepEqual(inspectCoreBoundary(root), [{ type: "absolute_machine_path", file: "apps/cli/config.mjs" }]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
