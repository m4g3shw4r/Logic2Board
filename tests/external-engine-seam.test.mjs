import test from "node:test";
import assert from "node:assert/strict";
import { runOptionalExternalEngine, validateExternalEngineDescriptor } from "../integrations/external-engine/src/seam.mjs";

const descriptor = { id:"synthetic-engine", version:"1.0.0", license:"MIT", inputReadiness:"controlled" };

test("optional external-engine absence is explicit and harmless", async () => {
  const result = await runOptionalExternalEngine(descriptor);
  assert.equal(result.outcome, "not_available");
  assert.equal(result.isolated, true);
  assert.equal(result.engine.mode, "optional-advisory");
});

test("optional engine descriptors require controlled provenance", () => {
  assert.throws(() => validateExternalEngineDescriptor({ id:"x", version:"1", license:"MIT", inputReadiness:"unknown" }), /controlled/);
});
