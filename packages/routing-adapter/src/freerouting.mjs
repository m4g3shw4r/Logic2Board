import { createHash, randomUUID } from "node:crypto";
import { basename, dirname, resolve } from "node:path";
import { lstat, readFile, realpath, rename, unlink } from "node:fs/promises";
import { canonicalRoots, canonicalSource } from "../../transactions/src/path-policy.mjs";
import { defaultRunner } from "../../compatibility/src/kicad-capabilities.mjs";

const hashBytes = bytes => createHash("sha256").update(bytes).digest("hex");
const samePath = (left, right) => process.platform === "win32"
  ? left.toLocaleLowerCase("en-US") === right.toLocaleLowerCase("en-US")
  : left === right;
const removeOwnedOutput = async path => {
  const info = await lstat(path).catch(error => error.code === "ENOENT" ? null : Promise.reject(error));
  if (info?.isFile() && !info.isSymbolicLink()) await unlink(path);
};
const parseSummary = text => {
  const match = String(text ?? "").match(/final score:\s*([0-9.]+)\s*\((\d+)\s+unrouted and (\d+)\s+violations\)/i);
  return match ? { score: Number(match[1]), unrouted: Number(match[2]), violations: Number(match[3]) } : null;
};

export const FREEROUTING_IMPORT_CAPABILITY = Object.freeze({
  status: "unsupported",
  operation: "kicad_cli_pcb_import",
  reason: "KiCad CLI 10.0.3 does not import Specctra session files; pcb import reports UNKNOWN file type."
});

export async function routeWithFreerouting({ java, jar, design, output, root, runner = defaultRunner }) {
  if (![java, jar, design, output, root].every(value => typeof value === "string" && value)) {
    return { status: "error", findings: [{ code: "input_invalid", message: "Java, JAR, design, output and root are required." }] };
  }
  let canonicalRoot, canonicalDesign;
  let result;
  const outputPath = resolve(output);
  let stagedOutput;
  try {
    [canonicalRoot] = await canonicalRoots([root]);
    canonicalDesign = await canonicalSource(design, [canonicalRoot]);
    const canonicalJar = await canonicalSource(jar, [canonicalRoot]);
    const outputDirectory = await realpath(dirname(outputPath));
    if (outputPath.includes("\0") || !samePath(outputDirectory, dirname(canonicalDesign))) {
      throw new Error("Routing output must be a sibling of the authorized design input");
    }
    const outputInfo = await lstat(outputPath).catch(error => error.code === "ENOENT" ? null : Promise.reject(error));
    if (outputInfo) throw new Error("Routing output already exists; use a disposable output path");
    stagedOutput = resolve(dirname(canonicalDesign), `${basename(outputPath)}.${randomUUID()}.l2b-output`);
    const command = [java, "-jar", canonicalJar, "-de", canonicalDesign, "-do", stagedOutput, "-l", "en", "-mt", "1"];
    const [designBytes, jarBytes] = await Promise.all([readFile(canonicalDesign), readFile(canonicalJar)]);
    const inputs = { designHash: hashBytes(designBytes), jarHash: hashBytes(jarBytes) };
    const execution = await runner(java, command.slice(1));
    if (!execution?.ok) {
      result = { status: "error", command, execution, inputs, findings: [{ code: "routing_failed", message: execution?.stderr || execution?.error || "Freerouting failed." }] };
    } else {
      await canonicalSource(stagedOutput, [canonicalRoot]);
      const finalInfo = await lstat(outputPath).catch(error => error.code === "ENOENT" ? null : Promise.reject(error));
      if (finalInfo) throw new Error("Routing output was created while the router was running");
      await rename(stagedOutput, outputPath);
      const outputBytes = await readFile(outputPath);
      result = { status: "pass", command, execution, inputs, output: { path: outputPath, hash: hashBytes(outputBytes), bytes: outputBytes.length, routing: parseSummary(execution.stdout) } };
    }
  } catch (error) {
    result = { status: "error", findings: [{ code: "routing_error", message: error.message }] };
  } finally {
    if (result?.status === "error" && stagedOutput) await removeOwnedOutput(stagedOutput).catch(error => {
      result.findings = [...(result.findings ?? []), { code: "cleanup_failed", message: error.message }];
    });
  }
  return result;
}
