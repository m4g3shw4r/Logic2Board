import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { assertModuleManifest, readModuleManifest } from "../packages/module-registry/src/manifest.mjs";
import { findModules, loadModuleCatalog } from "../packages/module-registry/src/registry.mjs";

const fixtureDirectory = join("fixtures", "modules");

test("module manifests validate and load as versioned metadata", async () => {
  const module = await readModuleManifest(join(fixtureDirectory, "bme280-sensor.module.json"));
  assert.equal(module.schemaVersion, "l2b.module.v1");
  assert.equal(module.interfaces[0].type, "i2c");
  assert.equal(module.validation.state, "provisional");
});

test("module catalog loading is deterministic and searchable", async () => {
  const catalog = await loadModuleCatalog(fixtureDirectory);
  assert.equal(catalog.length, 1);
  assert.deepEqual(findModules(catalog, { interfaceType: "i2c" }).map(module => module.id), ["bme280-sensor"]);
  assert.deepEqual(findModules(catalog, { text: "environmental" }).map(module => module.id), ["bme280-sensor"]);
  assert.deepEqual(findModules(catalog, { category: "actuator" }), []);
});

test("module validation rejects unsafe artifact paths and malformed identity", () => {
  const valid = {
    schemaVersion: "l2b.module.v1",
    id: "safe-module",
    version: "1.0.0",
    name: "Safe module",
    category: "sensor",
    interfaces: [],
    artifacts: { symbol: "symbols/safe.kicad_sym" },
    licenses: { hardware: "MIT", software: "MIT", documentation: "MIT" },
    validation: { state: "unknown" }
  };
  assert.doesNotThrow(() => assertModuleManifest(valid));
  assert.throws(() => assertModuleManifest({ ...valid, id: "Bad Module" }), /module\.id/);
  assert.throws(() => assertModuleManifest({ ...valid, artifacts: { symbol: "../outside.kicad_sym" } }), /relative path/);
  assert.throws(() => assertModuleManifest({ ...valid, validation: { state: "pass" } }), /validation\.state/);
});
