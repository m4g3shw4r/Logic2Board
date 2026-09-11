import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { validatePartEvidence } from "../packages/project-model/src/part-evidence.mjs";

const hash = value => createHash("sha256").update(value).digest("hex");
const footprint = '(footprint "test" (pad "1" smd rect) (pad "2" smd rect))';

function fixture() {
  const pins = [{ number: "1", name: "A", pad: "1" }, { number: "2", name: "B", pad: "2" }];
  return {
    requirementsHash: hash("100mA"),
    parts: {
      schemaVersion: 1,
      requirementsHash: hash("100mA"),
      parts: [{
        reference: "C1",
        manufacturer: "Example manufacturer",
        mpn: "EXACT-123",
        package: { code: "1206", pinCount: 2 },
        footprintId: "Capacitor_SMD:C_1206_3216Metric",
        footprintHash: hash(footprint),
        pinMap: pins,
        sources: [{ id: "datasheet", url: "https://example.com/datasheet.pdf", retrievedAt: "2026-09-09", locator: "page 1, pins and package", claims: { packageCode: "1206", pinCount: 2 } }],
        sourceReview: { reviewer: "fixture reviewer", reviewedAt: "2026-09-09", sourceIds: ["datasheet"], state: "reviewed", scope: "pin and package mapping" },
        assessments: [{ id: "applicability", state: "verified", statement: "Synthetic contract fixture only." }]
      }]
    },
    design: {
      components: [{ reference: "C1", manufacturer: "Example manufacturer", mpn: "EXACT-123", packageCode: "1206", footprintId: "Capacitor_SMD:C_1206_3216Metric", pins }],
      footprintSources: { "Capacitor_SMD:C_1206_3216Metric": footprint }
    }
  };
}

test("complete source-reviewed mapping has a bound deterministic identity", () => {
  const input = fixture();
  const result = validatePartEvidence(input);
  assert.equal(result.status, "pass");
  assert.equal(result.mappingStatus, "pass");
  assert.match(result.evidenceHash, /^[a-f0-9]{64}$/);
  assert.equal(validatePartEvidence(structuredClone(input)).evidenceHash, result.evidenceHash);
});

const negatives = [
  ["duplicate references", input => input.parts.parts.push(structuredClone(input.parts.parts[0])), "duplicate_reference"],
  ["missing MPN", input => delete input.parts.parts[0].mpn, "part_identity"],
  ["ambiguous package", input => input.parts.parts[0].package = { code: "1206 or 0805", pinCount: 2 }, "package_ambiguous"],
  ["missing pin", input => input.parts.parts[0].pinMap.pop(), "pin_mapping"],
  ["extra pin", input => input.parts.parts[0].pinMap.push({ number: "3", name: "C", pad: "3" }), "pin_mapping"],
  ["duplicate pin number", input => input.parts.parts[0].pinMap[1].number = "1", "pin_mapping"],
  ["same footprint ID changed bytes", input => input.design.footprintSources[input.parts.parts[0].footprintId] += "\n", "footprint_hash"],
  ["missing footprint source bytes", input => input.design.footprintSources = {}, "footprint_missing"],
  ["undeclared actual footprint pad", input => { const part = input.parts.parts[0]; input.design.footprintSources[part.footprintId] += ' (pad "3" smd rect)'; part.footprintHash = hash(input.design.footprintSources[part.footprintId]); }, "pad_mapping"],
  ["conflicting sources", input => input.parts.parts[0].sources.push({ ...input.parts.parts[0].sources[0], id: "second", claims: { packageCode: "0805" } }), "source_conflict"],
  ["missing locator", input => delete input.parts.parts[0].sources[0].locator, "source_invalid"],
  ["malformed source", input => input.parts.parts[0].sources.push(null), "source_invalid"],
  ["absent source review", input => delete input.parts.parts[0].sourceReview, "source_review_missing"],
  ["unbound source review", input => input.parts.parts[0].sourceReview.sourceIds = ["other-source"], "source_review_missing"],
  ["stale requirements", input => input.requirementsHash = hash("200mA"), "requirements_stale"],
  ["changed MPN", input => input.parts.parts[0].mpn = "DIFFERENT", "design_identity"],
  ["extra design component", input => input.design.components.push({ ...input.design.components[0], reference: "C2" }), "design_inventory"],
  ["expired sourcing", input => input.parts.parts[0].sourcing = [{ observedAt: "2020-01-01T00:00:00Z", expiresAt: "2020-01-02T00:00:00Z", region: "IN", quantityBreak: 1, currency: "INR", price: null, stockState: "unknown", leadTimeState: "unknown", source: "https://example.com/part" }], "sourcing_stale"]
];

for (const [name, edit, code] of negatives) test(`rejects ${name}`, () => {
  const input = fixture();
  edit(input);
  const result = validatePartEvidence(input);
  assert.notEqual(result.status, "pass");
  assert.ok(result.findings.some(item => item.code === code), JSON.stringify(result));
});

test("unreviewed engineering assumptions cannot become electrical acceptance", () => {
  const input = fixture();
  input.parts.parts[0].assessments[0].state = "provisional";
  const result = validatePartEvidence(input);
  assert.equal(result.mappingStatus, "pass");
  assert.equal(result.status, "insufficient_evidence");
});

test("unknown commercial evidence stays null and does not imply available stock", () => {
  const input = fixture();
  input.parts.parts[0].sourcing = [{ observedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 60000).toISOString(), region: "IN", quantityBreak: 1, currency: "INR", price: null, stockState: "unknown", leadTimeState: "unknown", source: "https://example.com/part" }];
  const before = structuredClone(input);
  assert.equal(validatePartEvidence(input).status, "pass");
  assert.deepEqual(input, before);
});

test("malformed inputs return findings rather than throwing", () => {
  for (const input of [null, {}, { parts: { parts: [null] } }, { parts: { parts: "bad" }, design: { components: "bad" } }]) {
    assert.equal(validatePartEvidence(input).status, "error");
  }
});

test("malformed collection types return findings rather than throwing", () => {
  for (const [field, code] of [["sources", "source_invalid"], ["pinMap", "pin_mapping"], ["assessments", "assessment_invalid"], ["sourcing", "sourcing_invalid"]]) {
    const input = fixture();
    input.parts.parts[0][field] = {};
    const result = validatePartEvidence(input);
    assert.notEqual(result.status, "pass");
    assert.ok(result.findings.some(item => item.code === code), JSON.stringify(result));
  }
});

test("reference manifest preserves exact identities and explicit uncertainty", async () => {
  const manifest = JSON.parse(await readFile(new URL("../fixtures/reference/ldo-3v3/parts.json", import.meta.url)));
  const requirements = JSON.parse(await readFile(new URL("../fixtures/reference/ldo-3v3/requirements.json", import.meta.url)));
  assert.equal(manifest.requirementsHash, hash(JSON.stringify(requirements)));
  assert.deepEqual(manifest.parts.map(part => part.reference).sort(), ["C1", "C2", "J1", "J2", "J3", "U1"]);
  assert.equal(manifest.parts.find(part => part.reference === "C1").mpn, "C3216X7R1H106K160AC");
  assert.ok(manifest.parts.some(part => part.assessments.some(assessment => assessment.state === "provisional")));
  assert.notEqual(validatePartEvidence({ parts: manifest, requirementsHash: manifest.requirementsHash }).status, "pass");
});
