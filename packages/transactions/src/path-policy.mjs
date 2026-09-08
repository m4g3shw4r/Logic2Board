import { lstat, realpath, mkdir } from "node:fs/promises";
import { resolve, relative, dirname, sep } from "node:path";

const fold = value => process.platform === "win32" ? value.toLocaleLowerCase("en-US") : value;
const inside = (root, candidate) => {
  const rel = relative(root, candidate);
  return rel === "" || (!rel.startsWith(".." + sep) && rel !== ".." && !rel.includes(".." + sep));
};

export async function canonicalRoots(roots) {
  if (!Array.isArray(roots) || roots.length === 0) throw new Error("Explicit allowed project roots are required");
  const result = [];
  for (const root of roots) {
    const absolute = resolve(root);
    const info = await lstat(absolute);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Allowed root must be a real directory: " + absolute);
    result.push(await realpath(absolute));
  }
  return [...new Set(result.map(fold))].map(key => result.find(value => fold(value) === key));
}

export async function canonicalSource(path, roots) {
  const requested = resolve(path), info = await lstat(requested);
  if (!info.isFile() || info.isSymbolicLink()) throw new Error("Source must be a regular non-link file");
  const actual = await realpath(requested);
  if (!roots.some(root => inside(root, actual))) throw new Error("Source escapes allowed project roots");
  return actual;
}

export async function canonicalInput(path, roots) {
  const requested = resolve(path), info = await lstat(requested);
  if ((!info.isFile() && !info.isDirectory()) || info.isSymbolicLink()) throw new Error("Input must be a regular non-link file or directory");
  const actual = await realpath(requested);
  if (!roots.some(root => inside(root, actual))) throw new Error("Input escapes allowed project roots");
  return actual;
}

// Creates transaction storage only after proving every existing ancestor is a
// real directory under the root.  This rejects junction/symlink escape paths.
export async function transactionPaths(root, source) {
  const storage = resolve(root, ".l2b");
  if (!inside(root, storage) || fold(storage) === fold(source)) throw new Error("Invalid transaction storage path");
  try { const info = await lstat(storage); if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Transaction storage is not a real directory"); }
  catch (error) { if (error.code !== "ENOENT") throw error; await mkdir(storage, { recursive: true }); }
  const actualStorage = await realpath(storage);
  if (!inside(root, actualStorage) || inside(actualStorage, source) || fold(actualStorage) === fold(dirname(source))) throw new Error("Transaction storage escapes project root or aliases source directory");
  for (const name of ["plans", "staging", "transactions", "evidence"]) {
    const path = resolve(actualStorage, name);
    if (!inside(actualStorage, path)) throw new Error("Transaction child escapes storage");
    try { const info = await lstat(path); if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Transaction child is a link or non-directory"); }
    catch (error) { if (error.code !== "ENOENT") throw error; await mkdir(path, { recursive: true }); }
  }
  return { storage: actualStorage, plans: resolve(actualStorage, "plans"), staging: resolve(actualStorage, "staging"), transactions: resolve(actualStorage, "transactions"), evidence: resolve(actualStorage, "evidence") };
}

// Runtime-only chat records use the same containment rules as transactions but
// do not create plans, staging, transaction, or evidence directories.
export async function sessionPaths(root) {
  const storage = resolve(root, ".l2b"), sessions = resolve(storage, "sessions");
  if (!inside(root, storage) || !inside(storage, sessions)) throw new Error("Invalid session storage path");
  for (const path of [storage, sessions]) {
    try { const info = await lstat(path); if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Session storage is a link or non-directory"); }
    catch (error) { if (error.code !== "ENOENT") throw error; await mkdir(path, { recursive:true }); }
  }
  const actualStorage=await realpath(storage), actualSessions=await realpath(sessions);
  if (!inside(root,actualStorage) || !inside(actualStorage,actualSessions)) throw new Error("Session storage escapes project root");
  return actualSessions;
}
