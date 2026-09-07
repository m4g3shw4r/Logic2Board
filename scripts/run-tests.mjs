import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

function findTests(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...findTests(path));
    else if (entry.name.endsWith(".test.mjs")) files.push(path);
  }
  return files.sort();
}

const tests = findTests("tests");
if (tests.length === 0) {
  console.error("No test files found under tests/");
  process.exitCode = 1;
} else {
  // Loading node:test files in-process preserves their TAP results while avoiding
  // an unnecessary child-process boundary in restricted developer sandboxes.
  for (const test of tests) await import(pathToFileURL(resolve(test)).href);
}
