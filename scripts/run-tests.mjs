import { readdirSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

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
  const result = spawnSync(process.execPath, ["--test", ...tests], { stdio: "inherit" });
  process.exitCode = result.status ?? 1;
}
