import { readFile, writeFile, rename, unlink, lstat } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { join, relative, sep } from "node:path";
import { parseSExpression, children, child, atoms, numeric } from "../../kicad-file-adapter/src/sexpr.mjs";
import { readNative } from "../../kicad-file-adapter/src/read.mjs";
import { selectMutationAdapter } from "../../kicad-file-adapter/src/registry.mjs";
import { canonicalRoots, canonicalSource, transactionPaths } from "./path-policy.mjs";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const stable = value => JSON.stringify(canonical(value));
const result = (outcome, fields = {}) => ({ outcome, ...fields });
const cleanNumber = value => typeof value === "number" && Number.isFinite(value) ? String(value) : null;
const sourceSnapshot = async path => { const bytes = await readFile(path); return { bytes, hash: sha256(bytes) }; };
const rootFor = (roots, path) => roots.find(root => path === root || path.startsWith(root + sep));

function footprintTargets(text, reference) {
  const root = parseSExpression(text), matches = [];
  for (const node of children(root, "footprint")) {
    const refs = children(node, "property").filter(entry => atoms(entry)[0] === "Reference");
    if (refs.length === 1 && atoms(refs[0])[1] === reference) matches.push(node);
  }
  return matches;
}
function targetDetails(text, reference) {
  const targets = footprintTargets(text, reference);
  if (targets.length !== 1) throw new Error(targets.length ? "Duplicate footprint target" : "Footprint target is missing");
  const at = child(targets[0], "at"), values = atoms(at);
  if (!at || (values.length !== 2 && values.length !== 3)) throw new Error("Footprint coordinate system is ambiguous");
  const coordinates = values.map(numeric);
  if (coordinates.some(value => value === null)) throw new Error("Footprint coordinates are invalid");
  return { node: targets[0], at, position: { x: coordinates[0], y: coordinates[1], rotation: coordinates.length === 3 ? coordinates[2] : null } };
}
function boardEvidence(bytes, source) {
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const parsed = readNative(text, { sourceId: source, bytes });
  if (!parsed.board || parsed.findings.some(f => ["blocked", "conflicting"].includes(f.state))) throw new Error("PCB is malformed, unsupported, or structurally ambiguous");
  return { text, parsed, source: parsed.source };
}
function identity(board) {
  return {
    footprints: board.footprints.map(item => item.reference.value).sort(),
    pads: board.footprints.map(item => [item.reference.value, ...item.pads.map(pad => `${pad.number.value}:${pad.net.value ?? ""}`).sort()]).sort(),
    nets: board.nets.map(net => net.name.value).sort(),
    tracks: board.tracks.map(item => item.net.value ?? "").sort(),
    vias: board.vias.map(item => item.net.value ?? "").sort(),
    zones: board.zones.map(item => item.net.value ?? "").sort(),
    unknown: board.unknown.map(item => item.text)
  };
}
function validatePlan(plan) {
  if (!plan || plan.schemaVersion !== "l2b.mutation-plan.v1" || plan.operation !== "move_footprint" || !Array.isArray(plan.sources) || plan.sources.length !== 1 || !plan.planId || !plan.contentHash) throw new Error("Malformed mutation plan fields");
  const copy = { ...plan }; delete copy.planId; delete copy.contentHash;
  const digest = sha256(Buffer.from(stable(copy)));
  if (digest !== plan.contentHash || plan.planId !== planIdentifier(copy)) throw new Error("Plan ID does not match canonical plan content");
}
function planIdentifier(planCore) {
  const payload = stable(planCore), digest = sha256(Buffer.from(payload));
  return `l2b1.${Buffer.from(payload).toString("base64url")}.${digest}`;
}
function planFromIdentifier(identifier) {
  if (typeof identifier !== "string" || identifier.length > 1_000_000) throw new Error("Malformed mutation plan ID");
  const parts = identifier.split(".");
  if (parts.length !== 3 || parts[0] !== "l2b1") throw new Error("Malformed mutation plan ID");
  const payload = Buffer.from(parts[1], "base64url").toString("utf8");
  if (sha256(Buffer.from(payload)) !== parts[2]) throw new Error("Mutation plan ID checksum mismatch");
  const core = JSON.parse(payload), plan = { ...core, contentHash: sha256(Buffer.from(stable(core))), planId: identifier };
  // The self-contained authorization token lets a later CLI process rehydrate
  // the exact immutable content without preview writing into a project.
  return plan;
}

async function loadTransaction(transactionId, roots) {
  if (typeof transactionId !== "string" || !/^[a-f0-9]{64}$/.test(transactionId)) throw new Error("Malformed transaction ID");
  let paths, transaction;
  for (const root of roots) {
    const candidate = await transactionPaths(root, join(root, "placeholder"));
    try {
      transaction = JSON.parse(await readFile(join(candidate.transactions, transactionId + ".json"), "utf8"));
      paths = candidate;
      break;
    } catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  if (!transaction || !paths) throw new Error("Transaction record is unavailable in allowed roots");
  if (transaction.schemaVersion !== "l2b.transaction.v1" || transaction.transactionId !== transactionId) throw new Error("Malformed transaction record");
  if (sha256(Buffer.from(transaction.planId + transaction.afterHash + transaction.backup)) !== transactionId) throw new Error("Transaction record integrity check failed");
  const plan = planFromIdentifier(transaction.planId);
  validatePlan(plan);
  if (plan.sources[0].path !== transaction.sourcePath || plan.sources[0].sha256 !== transaction.beforeHash) throw new Error("Transaction source does not match its immutable plan");
  const sourcePath = await canonicalSource(transaction.sourcePath, roots);
  return { transaction, paths, sourcePath, root:rootFor(roots, sourcePath) };
}

export async function readTransactionRecord(transactionId, { allowedRoots } = {}) {
  return loadTransaction(transactionId, await canonicalRoots(allowedRoots));
}

export async function describeTransaction(transactionId, { allowedRoots } = {}) {
  const loaded = await readTransactionRecord(transactionId, { allowedRoots });
  const current = await sourceSnapshot(loaded.sourcePath);
  let recoveryAvailable = false;
  try {
    const info = await lstat(loaded.transaction.backup);
    recoveryAvailable = info.isFile() && !info.isSymbolicLink() && sha256(await readFile(loaded.transaction.backup)) === loaded.transaction.beforeHash;
  } catch {}
  const currentState = current.hash === loaded.transaction.afterHash ? "applied_current" : current.hash === loaded.transaction.beforeHash ? "already_rolled_back" : "externally_modified";
  return {
    transactionId,
    operation:loaded.transaction.operation,
    sourcePath:relative(loaded.root, loaded.sourcePath),
    beforeHash:loaded.transaction.beforeHash,
    afterHash:loaded.transaction.afterHash,
    currentHash:current.hash,
    currentState,
    recoveryAvailable,
    rollbackEligible:currentState === "applied_current" && recoveryAvailable,
    effect:"Restore the exact pre-transaction bytes and SHA-256; no later source state will be overwritten."
  };
}

export async function previewMutation(intent, { allowedRoots, clock = () => new Date().toISOString() } = {}) {
  try {
    if (!intent || intent.operation !== "move_footprint" || typeof intent.source !== "string" || typeof intent.reference !== "string" || !intent.position) throw new Error("move_footprint requires source, one reference, and finite x/y coordinates");
    const x = cleanNumber(intent.position.x), y = cleanNumber(intent.position.y);
    if (x === null || y === null) throw new Error("Coordinates must be finite millimetres");
    const roots = await canonicalRoots(allowedRoots), sourcePath = await canonicalSource(intent.source, roots);
    const snapshot = await sourceSnapshot(sourcePath), evidence = boardEvidence(snapshot.bytes, sourcePath);
    const adapter = selectMutationAdapter(evidence.source.format, evidence.source.formatVersion, intent.operation);
    if (!adapter) return result("unsupported", { reason: "No verified mutation adapter for this KiCad format/version", maturity: "blocked" });
    const target = targetDetails(evidence.text, intent.reference);
    const semanticChanges = [{ kind: "footprint_position", reference: intent.reference, before: target.position, after: { x: Number(x), y: Number(y), rotation: target.position.rotation } }];
    const planCore = { schemaVersion: "l2b.mutation-plan.v1", operation: intent.operation, createdAt: clock(), allowedRoots: roots, sources: [{ path: sourcePath, sha256: snapshot.hash }], targets: [{ reference: intent.reference, sourcePath, originalPosition: target.position }], adapter, formatEvidence: { format: evidence.source.format, formatVersion: evidence.source.formatVersion, reader: evidence.source.adapter?.id ?? null }, preconditions: { exactTargetCount: 1, sourceHash: snapshot.hash, coordinateSystem: "pcb-mm-explicit-at", adapterCapability: "apply" }, semanticChanges, unsupportedData: evidence.parsed.board.unknown, assumptions: ["Coordinates are explicit KiCad PCB millimetres.", "Native validation is attempted only when an external validator is supplied."], requiredValidation: ["parse staged file", "reopen through selected adapter", "identity/connectivity/unknown-data comparison", "final hash verification"] };
    const planId = planIdentifier(planCore), plan = { ...planCore, contentHash: sha256(Buffer.from(stable(planCore))), planId };
    return result("pass", { eligibleToApply: true, planId, plan, diff: `footprint ${intent.reference}: at ${target.position.x} ${target.position.y} -> ${x} ${y}`, maturity: adapter.status });
  } catch (error) { return result(error.message.includes("No verified") ? "unsupported" : "fail", { eligibleToApply: false, message: error.message, maturity: "blocked" }); }
}

export async function applyMutation(planOrId, { allowedRoots, hooks = {}, nativeValidate } = {}) {
  let stage, sourcePath, backup, committed = false;
  try {
    const roots = await canonicalRoots(allowedRoots);
    let plan = planOrId;
    if (typeof planOrId === "string") plan = planFromIdentifier(planOrId);
    validatePlan(plan);
    if (stable(plan.allowedRoots) !== stable(roots)) throw new Error("Plan allowed-root precondition changed");
    sourcePath = await canonicalSource(plan.sources[0].path, roots);
    const paths = await transactionPaths(rootFor(roots, sourcePath), sourcePath);
    const before = await sourceSnapshot(sourcePath);
    if (before.hash !== plan.sources[0].sha256 || before.hash !== plan.preconditions.sourceHash) throw new Error("Stale plan: source hash changed");
    const evidence = boardEvidence(before.bytes, sourcePath), adapter = selectMutationAdapter(evidence.source.format, evidence.source.formatVersion, plan.operation);
    if (!adapter || stable(adapter) !== stable(plan.adapter)) throw new Error("Stale plan: adapter capability changed");
    const target = targetDetails(evidence.text, plan.targets[0].reference);
    if (stable(target.position) !== stable(plan.targets[0].originalPosition)) throw new Error("Stale plan: target precondition changed");
    const replacement = `(at ${cleanNumber(plan.semanticChanges[0].after.x)} ${cleanNumber(plan.semanticChanges[0].after.y)}${target.position.rotation === null ? "" : " " + target.position.rotation})`;
    const stagedText = evidence.text.slice(0, target.at.start) + replacement + evidence.text.slice(target.at.end);
    stage = join(paths.staging, plan.contentHash + "." + randomUUID() + ".kicad_pcb");
    await writeFile(stage, stagedText, { encoding: "utf8", flag: "wx" });
    await hooks.afterStage?.(stage);
    const staged = boardEvidence(await readFile(stage), sourcePath);
    const stagedTarget = targetDetails(staged.text, plan.targets[0].reference);
    if (stagedTarget.position.x !== plan.semanticChanges[0].after.x || stagedTarget.position.y !== plan.semanticChanges[0].after.y) throw new Error("Staged semantic change did not match plan");
    if (stable(identity(evidence.parsed.board)) !== stable(identity(staged.parsed.board))) throw new Error("Staged file changed identity, connectivity, or unknown data");
    const native = nativeValidate ? await nativeValidate(stage) : { outcome: "insufficient_evidence", reason: "No native validator available" };
    if (["fail", "error"].includes(native.outcome)) throw new Error("Native validation failed");
    await hooks.beforeReplace?.(stage);
    // A successful preview/stage is never authority to overwrite a later user
    // edit.  Check the source again at the final replace boundary.
    if ((await sourceSnapshot(sourcePath)).hash !== before.hash) throw new Error("Concurrent source modification detected before replacement");
    backup = join(paths.transactions, plan.contentHash + "." + Date.now() + ".before");
    await writeFile(backup, before.bytes, { flag: "wx" });
    // rename is the only source replacement; source is never edited in place.
    await rename(stage, sourcePath); stage = null; committed = true;
    const final = await sourceSnapshot(sourcePath);
    const reopened = boardEvidence(final.bytes, sourcePath);
    if (final.hash !== sha256(Buffer.from(stagedText)) || stable(identity(staged.parsed.board)) !== stable(identity(reopened.parsed.board))) throw new Error("Committed source did not reopen with expected final state");
    const transactionId = sha256(Buffer.from(plan.planId + final.hash + backup));
    const transaction = { schemaVersion: "l2b.transaction.v1", transactionId, planId: plan.planId, operation:plan.operation, sourcePath, beforeHash: before.hash, afterHash: final.hash, backup, adapter: plan.adapter, diff:plan.semanticChanges, validation: { structural: "pass", reopen: "pass", native }, committedAt: new Date().toISOString() };
    await writeFile(join(paths.transactions, transactionId + ".json"), stable(transaction), { flag: "wx" });
    return result("pass", { transaction, maturity: native.outcome === "pass" ? adapter.status : "provisional" });
  } catch (error) {
    if (stage) await unlink(stage).catch(() => {});
    // A post-replace validation/recording failure is never allowed to leave a
    // surprising applied edit. Restore the verified preceding bytes first.
    if (committed && sourcePath && backup) {
      try { const recovery = await readFile(backup); const restore = backup + ".restore." + randomUUID(); await writeFile(restore, recovery, { flag:"wx" }); await rename(restore, sourcePath); }
      catch (restoreError) { return result("error", { message: error.message + "; automatic recovery failed: " + restoreError.message, maturity:"blocked" }); }
    }
    return result("fail", { message: error.message, maturity: "blocked" });
  }
}

export async function rollbackMutation(transactionId, { allowedRoots } = {}) {
  try {
    const roots = await canonicalRoots(allowedRoots);
    const { transaction, paths, sourcePath } = await loadTransaction(transactionId, roots), current = await sourceSnapshot(sourcePath);
    if (current.hash === transaction.beforeHash) throw new Error("Rollback rejected: transaction is already rolled back");
    if (current.hash !== transaction.afterHash) throw new Error("Rollback rejected: source diverged after transaction");
    const backupInfo = await lstat(transaction.backup); if (!backupInfo.isFile() || backupInfo.isSymbolicLink()) throw new Error("Rollback recovery data is unavailable");
    const original = await readFile(transaction.backup); if (sha256(original) !== transaction.beforeHash) throw new Error("Rollback recovery hash mismatch");
    const stage = join(paths.staging, transactionId + ".rollback." + randomUUID()); await writeFile(stage, original, { flag: "wx" }); await rename(stage, sourcePath);
    if ((await sourceSnapshot(sourcePath)).hash !== transaction.beforeHash) throw new Error("Rollback final hash verification failed");
    return result("pass", { transactionId, restoredHash: transaction.beforeHash, maturity: "verified" });
  } catch (error) { return result("fail", { message: error.message, maturity: "blocked" }); }
}
