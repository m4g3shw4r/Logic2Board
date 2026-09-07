import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";

const CORE_ROOTS = ["apps", "packages", "schemas", "fixtures", "integrations"];
const TEXT_EXTENSIONS = new Set([
  ".js", ".mjs", ".cjs", ".ts", ".mts", ".cts",
  ".json", ".yaml", ".yml", ".md", ".txt",
  ".kicad_sch", ".kicad_pcb", ".kicad_pro", ".kicad_mod", ".kicad_sym", ".net"
]);
const FORBIDDEN_PRODUCT_TERMS = /\b(?:calton|voltsense|voltsen)\b/i;
const ABSOLUTE_MACHINE_PATH = /(?:[A-Za-z]:[\\/]+(?:Users|Kicad|K1CAD)|\/(?:home|Users)\/)/i;

function walk(directory) {
  const result = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const full = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...walk(full));
    else result.push(full);
  }
  return result;
}

function isText(file) {
  return TEXT_EXTENSIONS.has(file.slice(file.lastIndexOf(".")).toLowerCase());
}

export function inspectCoreBoundary(root = process.cwd()) {
  const findings = [];
  for (const coreRoot of CORE_ROOTS) {
    const directory = join(root, coreRoot);
    if (!existsSync(directory) || !statSync(directory).isDirectory()) continue;
    for (const file of walk(directory)) {
      if (!isText(file)) continue;
      const text = readFileSync(file, "utf8");
      const relativePath = relative(root, file).split(sep).join("/");
      if (FORBIDDEN_PRODUCT_TERMS.test(text)) {
        findings.push({ type: "product_reference", file: relativePath });
      }
      if (ABSOLUTE_MACHINE_PATH.test(text)) {
        findings.push({ type: "absolute_machine_path", file: relativePath });
      }
    }
  }
  return findings;
}

function main() {
  const findings = inspectCoreBoundary();
  if (findings.length > 0) {
    console.error(JSON.stringify({ status: "fail", findings }, null, 2));
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({
      status: "pass",
      scanned_roots: CORE_ROOTS,
      policy: "Core code and fixtures must remain product-independent and machine-independent."
    }, null, 2));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
