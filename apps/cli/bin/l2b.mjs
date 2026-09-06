#!/usr/bin/env node
import { discoverKiCad, executableCandidates } from "../../../packages/compatibility/src/kicad-capabilities.mjs";

function usage() {
  return [
    "Usage:",
    "  l2b doctor [--kicad-cli <path>]",
    "  l2b compatibility"
  ].join("\n");
}

function json(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

const [command, ...argumentsList] = process.argv.slice(2);
if (!command || ["--help", "-h"].includes(command)) {
  process.stdout.write(`${usage()}\n`);
  process.exitCode = command ? 0 : 1;
} else if (command === "doctor") {
  const index = argumentsList.indexOf("--kicad-cli");
  const explicit = index >= 0 ? argumentsList[index + 1] : null;
  if (index >= 0 && !explicit) {
    process.stderr.write("--kicad-cli requires a path\n");
    process.exitCode = 1;
  } else {
    const result = await discoverKiCad({
      candidates: explicit ? [explicit] : executableCandidates()
    });
    json({
      tool: "logic2board",
      command: "doctor",
      selected: result.selected,
      attempts: result.attempts,
      diagnostics: result.diagnostics ?? []
    });
    process.exitCode = result.selected ? 0 : 2;
  }
} else if (command === "compatibility") {
  json({
    tool: "logic2board",
    command: "compatibility",
    policy: "Operation support is enabled only after runtime detection and fixture verification.",
    generations: {
      "10": "primary; mutations require preview and round-trip proof",
      "9": "secondary; mutations require preview and round-trip proof",
      "8": "provisional; read-only until operation proof exists",
      "7": "provisional; read-only until operation proof exists",
      "6": "experimental inspection only",
      "other": "unsupported"
    }
  });
} else {
  process.stderr.write(`Unknown command: ${command}\n${usage()}\n`);
  process.exitCode = 1;
}
