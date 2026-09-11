import { readFile } from "node:fs/promises";

export const MODULE_MANIFEST_VERSION = "l2b.module.v1";
export const MODULE_VALIDATION_STATES = Object.freeze(["verified", "provisional", "unknown", "conflicting", "blocked"]);

const idPattern = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const semverPattern = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
const relativePathPattern = /^(?![\\/])(?!(?:[A-Za-z]:|\\\\))(?!(?:\.{1,2})(?:[\\/]|$))(?!(?:.*[\\/])?\.{2}(?:[\\/]|$)).+$/;

const fail = (path, message) => {
  throw new TypeError(`${path} ${message}`);
};

const requiredString = (value, path, { pattern } = {}) => {
  if (typeof value !== "string" || !value.trim()) fail(path, "must be a non-empty string");
  if (pattern && !pattern.test(value)) fail(path, "has an invalid format");
  return value;
};

const stringArray = (value, path) => {
  if (!Array.isArray(value)) fail(path, "must be an array");
  value.forEach((item, index) => requiredString(item, `${path}[${index}]`));
  return value;
};

const record = (value, path) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(path, "must be an object");
  return value;
};

function validateArtifactPaths(artifacts) {
  record(artifacts, "artifacts");
  for (const [name, value] of Object.entries(artifacts)) {
    if (typeof value === "string") {
      requiredString(value, `artifacts.${name}`);
      if (!relativePathPattern.test(value)) fail(`artifacts.${name}`, "must be a relative path without traversal");
      continue;
    }
    if (Array.isArray(value)) {
      value.forEach((path, index) => {
        requiredString(path, `artifacts.${name}[${index}]`);
        if (!relativePathPattern.test(path)) fail(`artifacts.${name}[${index}]`, "must be a relative path without traversal");
      });
      continue;
    }
    fail(`artifacts.${name}`, "must be a relative path or an array of relative paths");
  }
}

function validateInterfaces(interfaces) {
  if (!Array.isArray(interfaces)) fail("interfaces", "must be an array");
  interfaces.forEach((entry, index) => {
    const path = `interfaces[${index}]`;
    record(entry, path);
    requiredString(entry.type, `${path}.type`);
    if (entry.voltage !== undefined) requiredString(entry.voltage, `${path}.voltage`);
    if (entry.defaultAddress !== undefined) requiredString(entry.defaultAddress, `${path}.defaultAddress`);
    if (entry.pins !== undefined) {
      record(entry.pins, `${path}.pins`);
      for (const [name, pin] of Object.entries(entry.pins)) requiredString(pin, `${path}.pins.${name}`);
    }
  });
}

function validateValidation(validation) {
  record(validation, "validation");
  if (!MODULE_VALIDATION_STATES.includes(validation.state)) fail("validation.state", "is not a supported validation state");
  if (validation.checks !== undefined) {
    record(validation.checks, "validation.checks");
    for (const [name, state] of Object.entries(validation.checks)) {
      if (!MODULE_VALIDATION_STATES.includes(state)) fail(`validation.checks.${name}`, "is not a supported validation state");
    }
  }
}

export function assertModuleManifest(module) {
  record(module, "module");
  if (module.schemaVersion !== MODULE_MANIFEST_VERSION) fail("module.schemaVersion", `must equal ${MODULE_MANIFEST_VERSION}`);
  requiredString(module.id, "module.id", { pattern: idPattern });
  requiredString(module.version, "module.version", { pattern: semverPattern });
  requiredString(module.name, "module.name");
  requiredString(module.category, "module.category");
  if (module.description !== undefined) requiredString(module.description, "module.description");

  record(module.licenses, "module.licenses");
  for (const name of ["hardware", "software", "documentation"]) requiredString(module.licenses[name], `module.licenses.${name}`);

  validateInterfaces(module.interfaces);
  validateArtifactPaths(module.artifacts);
  validateValidation(module.validation);

  if (module.manufacturerParts !== undefined) stringArray(module.manufacturerParts, "module.manufacturerParts");
  if (module.compatibleBoards !== undefined) stringArray(module.compatibleBoards, "module.compatibleBoards");
  if (module.sourceUrls !== undefined) stringArray(module.sourceUrls, "module.sourceUrls");
  if (module.examples !== undefined) stringArray(module.examples, "module.examples");

  return module;
}

export async function readModuleManifest(path) {
  const text = await readFile(path, "utf8");
  let module;
  try {
    module = JSON.parse(text);
  } catch (error) {
    throw new SyntaxError(`Invalid module manifest JSON: ${error.message}`);
  }
  return assertModuleManifest(module);
}
