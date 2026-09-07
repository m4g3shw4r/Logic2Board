import { readFile, unlink } from "node:fs/promises";
import { dirname, join, parse } from "node:path";
import { randomUUID } from "node:crypto";
import { defaultRunner } from "../../compatibility/src/kicad-capabilities.mjs";

const command = (executable, report, source) => [executable, "pcb", "drc", "--format", "json", "--severity-all", "--output", report, source];

// Runs only against a transaction staging copy. KiCad may create a sibling
// .kicad_prl while opening the board, so both temporary by-products are removed.
export async function validateStagedPcbWithKiCad({ executable, source, version, runner = defaultRunner }) {
  const directory = dirname(source), base = parse(source).name;
  const report = join(directory, `.${base}.${randomUUID()}.drc.json`);
  const projectLocalSettings = join(directory, `${base}.kicad_prl`);
  const args = command(executable, report, source);
  try {
    const execution = await runner(executable, args.slice(1));
    if (!execution.ok) return { outcome:"fail", executable, version, command:args, exitCode:execution.code, timedOut:execution.timed_out, stderr:execution.stderr || execution.error || "KiCad PCB DRC failed" };
    let findings;
    try { findings = JSON.parse(await readFile(report,"utf8")); }
    catch (error) { return { outcome:"fail", executable, version, command:args, exitCode:execution.code, reason:"KiCad PCB DRC did not produce a valid JSON report", detail:error.message }; }
    return { outcome:"pass", executable, version, command:args, exitCode:execution.code, report:{ kicadVersion:findings.kicad_version ?? null, violations:Array.isArray(findings.violations) ? findings.violations.length : null, unconnectedItems:Array.isArray(findings.unconnected_items) ? findings.unconnected_items.length : null } };
  } finally {
    await Promise.all([unlink(report).catch(()=>{}), unlink(projectLocalSettings).catch(()=>{})]);
  }
}
