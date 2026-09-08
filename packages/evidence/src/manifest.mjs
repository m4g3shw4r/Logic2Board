import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readTransactionRecord } from "../../transactions/src/service.mjs";

const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const stable = value => JSON.stringify(canonical(value));

export function createEvidenceManifest(transaction, { createdAt = new Date().toISOString(), currentSourceHash } = {}) {
  if (!transaction || transaction.schemaVersion !== "l2b.transaction.v1" || !transaction.transactionId || !transaction.beforeHash || !transaction.afterHash) throw new Error("A valid transaction record is required for evidence");
  if (currentSourceHash !== transaction.afterHash) throw new Error("Evidence rejected: transaction output is stale or unavailable");
  const native = transaction.validation?.native ?? { outcome:"insufficient_evidence", reason:"No native validator available" };
  const core = {
    schemaVersion: "l2b.evidence-manifest.v1",
    createdAt,
    operation: transaction.operation ?? "move_footprint",
    transactionId: transaction.transactionId,
    planId: transaction.planId,
    sources: [{ role:"pre_change_source", sha256:transaction.beforeHash }],
    outputs: [{ role:"committed_source", sha256:transaction.afterHash }],
    toolVersions: native.executable ? [{ tool:"kicad-cli", version:native.version ?? null }] : [],
    invokedCommands: native.command ? [native.command] : [],
    findings: native.report ? [{ kind:"native_pcb_drc", violations:native.report.violations ?? null, unconnectedItems:native.report.unconnectedItems ?? null, reportVersion:native.report.kicadVersion ?? null }] : [],
    waivers: [],
    diff: transaction.diff ?? [],
    validation: transaction.validation,
    rollback: { transactionId:transaction.transactionId, beforeSha256:transaction.beforeHash, recoveryAvailable:true },
    readiness: "insufficient_evidence",
    limitations: ["Evidence records execution and hashes; it does not establish electrical closure, manufacturing readiness, or general KiCad write compatibility."]
  };
  return { ...core, manifestHash:hash(Buffer.from(stable(core))) };
}

export function verifyEvidenceFreshness(manifest, { currentOutputHash } = {}) {
  if (!manifest || manifest.schemaVersion !== "l2b.evidence-manifest.v1" || !Array.isArray(manifest.outputs) || manifest.outputs.length !== 1) return { state:"invalid", reason:"Malformed evidence manifest" };
  const core = { ...manifest }; delete core.manifestHash;
  if (typeof manifest.manifestHash !== "string" || hash(Buffer.from(stable(core))) !== manifest.manifestHash) return { state:"invalid", reason:"Evidence manifest hash does not match its content" };
  const expected = manifest.outputs[0].sha256;
  if (!currentOutputHash) return { state:"unknown", reason:"Current output hash is unavailable" };
  return currentOutputHash === expected ? { state:"fresh" } : { state:"stale", reason:"Committed output hash no longer matches evidence" };
}

export async function emitTransactionEvidence(transactionId, { allowedRoots, clock = () => new Date().toISOString() } = {}) {
  const { transaction, paths, sourcePath } = await readTransactionRecord(transactionId, { allowedRoots });
  const manifest = createEvidenceManifest(transaction, { createdAt:clock(), currentSourceHash:hash(await readFile(sourcePath)) });
  const destination = join(paths.evidence, transactionId + ".json");
  await writeFile(destination, stable(manifest), { encoding:"utf8", flag:"wx" });
  return { outcome:"pass", manifest, location:destination, freshness:{ state:"fresh" } };
}
