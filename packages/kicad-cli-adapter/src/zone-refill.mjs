import { createHash } from "node:crypto";
import { copyFile, lstat, open, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, parse, join } from "node:path";
import { randomUUID } from "node:crypto";
import { defaultRunner } from "../../compatibility/src/kicad-capabilities.mjs";
import { canonicalRoots, canonicalSource } from "../../transactions/src/path-policy.mjs";

const hashBytes = bytes => createHash("sha256").update(bytes).digest("hex");

async function acquireLock(lock, candidate) {
  const token = randomUUID();
  const metadata = JSON.stringify({ candidate, pid: process.pid, token, startedAt: new Date().toISOString() });
  try {
    const handle = await open(lock, "wx");
    await handle.writeFile(metadata);
    return { handle, token };
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    let owner;
    try {
      owner = JSON.parse(await readFile(lock, "utf8"));
    } catch {
      throw new Error(`Candidate refill is already locked: ${error.message}`);
    }
    let ownerAlive = true;
    if (!Number.isInteger(owner?.pid) || owner.pid <= 0) {
      ownerAlive = false;
    } else {
      try {
        process.kill(owner.pid, 0);
      } catch (probeError) {
        ownerAlive = probeError.code !== "ESRCH";
      }
    }
    if (ownerAlive) throw new Error(`Candidate refill is already locked: ${error.message}`);
    await unlink(lock);
    const handle = await open(lock, "wx");
    await handle.writeFile(metadata);
    return { handle, token };
  }
}

async function releaseLock(lock, token) {
  const owner = await readFile(lock, "utf8").catch(error => error.code === "ENOENT" ? null : Promise.reject(error));
  if (owner && JSON.parse(owner).token === token) await unlink(lock);
}

async function commitCandidate(path, expectedHash, bytes) {
  const info = await lstat(path);
  if (!info.isFile() || info.isSymbolicLink() || hashBytes(await readFile(path)) !== expectedHash) {
    throw new Error("Candidate changed or is no longer a regular file under the authorized root");
  }
  const temporary = `${path}.${randomUUID()}.l2b-new`;
  const backup = `${path}.${randomUUID()}.l2b-backup`;
  await writeFile(temporary, bytes, { flag: "wx" });
  let movedOriginal = false;
  let committedVerified = false;
  try {
    await rename(path, backup);
    movedOriginal = true;
    await rename(temporary, path);
    const committed = await readFile(path);
    if (hashBytes(committed) !== hashBytes(bytes)) throw new Error("Committed candidate hash does not match staged refill bytes");
    committedVerified = true;
    try {
      await unlink(backup);
    } catch (error) {
      // The committed bytes were verified; retain success while exposing the
      // recoverable backup-cleanup warning to the caller.
      return { backup, warning: `Candidate committed but backup cleanup failed: ${error.message}` };
    }
  } catch (error) {
    await unlink(temporary).catch(() => {});
    error.backup = backup;
    if (movedOriginal && !committedVerified) {
      await unlink(path).catch(() => {});
      try {
        await rename(backup, path);
      } catch (restoreError) {
        const recoveryError = new Error(`${error.message}; failed to restore original candidate: ${restoreError.message}`);
        recoveryError.backup = backup;
        recoveryError.recoveryFailed = true;
        throw recoveryError;
      }
    }
    throw error;
  }
}

export async function refillZones({ executable, candidate, root, runner = defaultRunner, remove = unlink }) {
  if (typeof executable !== "string" || !executable || typeof candidate !== "string" || !candidate || typeof root !== "string" || !root) {
    return { status: "error", findings: [{ code: "input_invalid", message: "Executable, candidate and root are required." }] };
  }
  let canonicalRoot, canonicalCandidate;
  try {
    [canonicalRoot] = await canonicalRoots([root]);
    canonicalCandidate = await canonicalSource(candidate, [canonicalRoot]);
  } catch (error) {
    return { status: "error", findings: [{ code: "path_invalid", message: error.message }] };
  }
  const directory = dirname(canonicalCandidate);
  const stem = parse(canonicalCandidate).name;
  const stage = join(directory, `.${stem}.${randomUUID()}.kicad_pcb`);
  const report = join(directory, `.${stem}.${randomUUID()}.refill.json`);
  const settings = join(directory, `${parse(stage).name}.kicad_prl`);
  const lock = join(directory, `.${stem}.l2b-refill.lock`);
  const command = [executable, "pcb", "drc", "--format", "json", "--severity-all", "--refill-zones", "--save-board", "--output", report, stage];
  let lockHandle;
  let lockToken;
  try {
    const acquired = await acquireLock(lock, canonicalCandidate);
    lockHandle = acquired.handle;
    lockToken = acquired.token;
  } catch (error) {
    return { status: "error", findings: [{ code: "refill_locked", message: `Candidate refill is already locked: ${error.message}` }] };
  }
  let before;
  try {
    before = await readFile(canonicalCandidate);
    await copyFile(canonicalCandidate, stage);
  } catch (error) {
    await lockHandle?.close().catch(() => {});
    await releaseLock(lock, lockToken).catch(() => {});
    return { status: "error", findings: [{ code: "candidate_unreadable", message: error.message }], command };
  }
  const contextHashes = { candidateBefore: hashBytes(before), root: hashBytes(Buffer.from(canonicalRoot)) };
  let execution;
  let result;
  let backup;
  let retainBackup = false;
  try {
    execution = await runner(executable, command.slice(1));
    if (!execution?.ok) {
      result = { status: "error", beforeHash: contextHashes.candidateBefore, contextHashes, execution, command, findings: [{ code: "refill_failed", message: execution?.stderr || execution?.error || "KiCad refill failed." }] };
    } else {
      let findings;
      try {
        findings = JSON.parse(await readFile(report, "utf8"));
      } catch (error) {
        result = { status: "error", beforeHash: contextHashes.candidateBefore, contextHashes, execution, command, findings: [{ code: "report_invalid", message: error.message }] };
      }
      if (!result) {
        const after = await readFile(stage);
        const afterHash = hashBytes(after);
        if (after.equals(before)) {
          result = { status: "error", beforeHash: contextHashes.candidateBefore, afterHash, contextHashes, execution, command, report: findings, findings: [{ code: "fill_not_saved", message: "KiCad completed without changing the staged candidate bytes." }] };
        } else {
          const commit = await commitCandidate(canonicalCandidate, contextHashes.candidateBefore, after);
          backup = commit?.backup;
          result = { status: "pass", beforeHash: contextHashes.candidateBefore, afterHash: hashBytes(await readFile(canonicalCandidate)), contextHashes, execution, command, report: { kicadVersion: findings.kicad_version ?? null, violations: Array.isArray(findings.violations) ? findings.violations.length : null, unconnectedItems: Array.isArray(findings.unconnected_items) ? findings.unconnected_items.length : null } };
          if (commit?.warning) result.findings = [{ code: "backup_cleanup_warning", message: commit.warning }];
        }
      }
    }
  } catch (error) {
    backup ??= error.backup;
    retainBackup = error.recoveryFailed === true;
    const observed = await readFile(stage).then(hashBytes).catch(() => null);
    result = { status: "error", beforeHash: contextHashes.candidateBefore, afterHash: observed, contextHashes, execution, command, findings: [{ code: "refill_error", message: error.message }, ...(retainBackup ? [{ code: "recovery_backup_retained", path: backup }] : [])] };
  } finally {
    await lockHandle?.close().catch(() => {});
    const cleanup = await Promise.allSettled([remove(report), remove(settings), remove(stage), releaseLock(lock, lockToken), ...(backup && !retainBackup ? [remove(backup)] : [])]);
    const failures = cleanup.filter(item => item.status === "rejected" && item.reason?.code !== "ENOENT").map(item => item.reason.message);
    if (failures.length) {
      result ??= { status: "error", beforeHash: contextHashes.candidateBefore, contextHashes, execution, command, findings: [] };
      result.findings = [...(result.findings ?? []), { code: "cleanup_failed", message: failures.join("; ") }];
      if (result.status === "pass") result.status = "pass_with_cleanup_failure";
    }
  }
  return result;
}
