import { createHash } from "node:crypto";
import { basename, dirname, resolve } from "node:path";
import { lstat, readFile, realpath, rename, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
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
const helper = fileURLToPath(new URL("../../../scripts/import-specctra.py", import.meta.url));

export async function importSpecctraSession({ python, board, session, output, root, runner = defaultRunner }) {
  if (![python, board, session, output, root].every(value => typeof value === "string" && value)) {
    return { status: "error", findings: [{ code: "input_invalid", message: "Python, board, session, output and root are required." }] };
  }
  try {
    const [canonicalRoot] = await canonicalRoots([root]);
    const canonicalBoard = await canonicalSource(board, [canonicalRoot]);
    const canonicalSession = await canonicalSource(session, [canonicalRoot]);
    const outputPath = resolve(output);
    let stagedOutput;
    const outputDirectory = await realpath(dirname(outputPath));
    if (!samePath(outputDirectory, dirname(canonicalBoard))) throw new Error("Imported output must be a sibling of the authorized board input");
    if (!outputPath.toLowerCase().endsWith(".kicad_pcb")) throw new Error("Imported output must use the .kicad_pcb extension");
    stagedOutput = resolve(
      dirname(canonicalBoard),
      `${basename(outputPath, ".kicad_pcb")}.${randomUUID()}.kicad_pcb`
    );
    const sidecars = [`${stagedOutput.slice(0, -".kicad_pcb".length)}.kicad_prl`, `${stagedOutput.slice(0, -".kicad_pcb".length)}.kicad_pro`];
    const existing = await Promise.all([outputPath, ...sidecars].map(path => lstat(path).catch(error => error.code === "ENOENT" ? null : Promise.reject(error))));
    if (existing.some(Boolean)) throw new Error("Imported output or KiCad sidecar already exists; use a disposable output path");
    const command = [python, helper, canonicalBoard, canonicalSession, stagedOutput];
    const [boardBytes, sessionBytes] = await Promise.all([readFile(canonicalBoard), readFile(canonicalSession)]);
    const inputs = { boardHash: hashBytes(boardBytes), sessionHash: hashBytes(sessionBytes) };
    let result;
    let committed = false;
    try {
      const execution = await runner(python, command.slice(1));
      if (!execution?.ok) {
        result = { status: "error", command, execution, inputs, findings: [{ code: "session_import_failed", message: execution?.stderr || execution?.error || "KiCad Specctra session import failed." }] };
      } else {
        await canonicalSource(stagedOutput, [canonicalRoot]);
        const finalInfo = await lstat(outputPath).catch(error => error.code === "ENOENT" ? null : Promise.reject(error));
        if (finalInfo) throw new Error("Imported output was created while KiCad was running");
        await rename(stagedOutput, outputPath);
        committed = true;
        const outputBytes = await readFile(outputPath);
        result = { status: "pass", command, execution, inputs, output: { path: outputPath, hash: hashBytes(outputBytes), bytes: outputBytes.length } };
      }
    } finally {
      const cleanup = await Promise.allSettled([
        ...sidecars.map(path => unlink(path)),
        ...(result?.status === "error" ? [removeOwnedOutput(stagedOutput)] : [])
      ]);
      const failures = cleanup.filter(item => item.status === "rejected" && item.reason?.code !== "ENOENT").map(item => item.reason.message);
      if (failures.length) {
        result ??= { status: "error", command, findings: [] };
        result.findings = [...(result.findings ?? []), { code: "cleanup_failed", message: failures.join("; ") }];
        if (result.status === "pass") result.status = committed ? "pass_with_cleanup_failure" : "error";
      }
    }
    return result;
  } catch (error) {
    return { status: "error", findings: [{ code: "session_import_error", message: error.message }] };
  }
}
