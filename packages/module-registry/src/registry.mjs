import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { readModuleManifest } from "./manifest.mjs";

export async function loadModuleCatalog(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const manifests = [];
  for (const entry of entries.filter(item => item.isFile() && item.name.endsWith(".module.json")).sort((a, b) => a.name.localeCompare(b.name))) {
    manifests.push(await readModuleManifest(join(directory, entry.name)));
  }
  const ids = new Set();
  for (const module of manifests) {
    if (ids.has(module.id)) throw new Error(`Duplicate module ID: ${module.id}`);
    ids.add(module.id);
  }
  return Object.freeze(manifests);
}

export function findModules(catalog, query = {}) {
  if (!Array.isArray(catalog)) throw new TypeError("catalog must be an array");
  const text = typeof query.text === "string" ? query.text.trim().toLowerCase() : "";
  const category = typeof query.category === "string" ? query.category : null;
  const interfaceType = typeof query.interfaceType === "string" ? query.interfaceType : null;
  const validationState = typeof query.validationState === "string" ? query.validationState : null;
  return catalog.filter(module => {
    if (category && module.category !== category) return false;
    if (validationState && module.validation.state !== validationState) return false;
    if (interfaceType && !module.interfaces.some(entry => entry.type === interfaceType)) return false;
    if (!text) return true;
    return [module.id, module.name, module.description ?? "", module.category, ...module.manufacturerParts ?? [], ...module.compatibleBoards ?? []]
      .join(" ").toLowerCase().includes(text);
  });
}
