import { createHash } from "node:crypto";

const HEX = /^[a-f0-9]{64}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:T.*)?$/;

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function finding(code, state, message, entities = []) {
  return { code, state, severity: state === "verified" ? "warning" : "error", message, entities };
}

function fail(result, code, message, entities = []) {
  result.findings.push(finding(code, "blocked", message, entities));
}

function parsePads(source) {
  const pads = [];
  const pattern = /\(pad\s+"([^"]+)"(?:\s+|\))([\s\S]*?)(?=\(pad\s+"|$)/g;
  for (const match of source.matchAll(pattern)) pads.push(match[1]);
  return pads;
}

function validObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function sourceClaims(part, sources, result) {
  const claims = sources.filter(validObject).map(source => source.claims ?? {});
  for (const field of ["packageCode", "pinCount"]) {
    const values = [...new Set(claims.map(claim => claim[field]).filter(value => value !== undefined))];
    if (values.length > 1) fail(result, "source_conflict", `Sources disagree on ${field}`, [part.reference]);
  }
}

function validatePart(part, input, result) {
  if (!validObject(part)) {
    fail(result, "part_invalid", "Part record must be an object");
    return;
  }
  const required = ["reference", "manufacturer", "mpn", "package", "footprintId", "footprintHash", "pinMap", "sources", "sourceReview", "assessments"];
  for (const field of required) if (!Object.hasOwn(part, field)) fail(result, "part_identity", `Part is missing ${field}`, [part.reference ?? "unknown"]);
  if (!part.reference || !part.manufacturer || !part.mpn) fail(result, "part_identity", "Manufacturer, MPN and reference are required", [part.reference ?? "unknown"]);
  if (!validObject(part.package) || typeof part.package.code !== "string" || !Number.isInteger(part.package.pinCount)) {
    fail(result, "package_ambiguous", "Package code and pin count must be explicit", [part.reference ?? "unknown"]);
  } else if (/[?/,]| or /i.test(part.package.code)) {
    fail(result, "package_ambiguous", "Package code is ambiguous", [part.reference]);
  }
  if (!HEX.test(part.footprintHash ?? "")) fail(result, "footprint_hash", "Footprint hash must be a SHA-256 digest", [part.reference ?? "unknown"]);
  const pinMap = Array.isArray(part.pinMap) ? part.pinMap : [];
  const sources = Array.isArray(part.sources) ? part.sources : [];
  const assessments = Array.isArray(part.assessments) ? part.assessments : [];
  const sourcing = Array.isArray(part.sourcing) ? part.sourcing : [];
  if (part.pinMap !== undefined && !Array.isArray(part.pinMap)) fail(result, "pin_mapping", "Pin mapping must be an array", [part.reference ?? "unknown"]);
  if (part.sources !== undefined && !Array.isArray(part.sources)) fail(result, "source_invalid", "Sources must be an array", [part.reference ?? "unknown"]);
  if (part.assessments !== undefined && !Array.isArray(part.assessments)) fail(result, "assessment_invalid", "Assessments must be an array", [part.reference ?? "unknown"]);
  if (part.sourcing !== undefined && !Array.isArray(part.sourcing)) fail(result, "sourcing_invalid", "Sourcing observations must be an array", [part.reference ?? "unknown"]);
  if (!Array.isArray(part.pinMap) || pinMap.length !== (part.package?.pinCount ?? -1)) {
    fail(result, "pin_mapping", "Pin mapping count does not match package pin count", [part.reference ?? "unknown"]);
  }
  const pinKeys = new Set();
  const pinNumbers = new Set();
  const padNumbers = new Set();
  for (const pin of pinMap) {
    if (!validObject(pin) || !pin.number || !pin.name || !pin.pad || pinKeys.has(`${pin.number}:${pin.pad}`) || pinNumbers.has(String(pin.number)) || padNumbers.has(String(pin.pad))) {
      fail(result, "pin_mapping", "Pin mapping entries must have unique number and pad fields", [part.reference ?? "unknown"]);
    }
    pinKeys.add(`${pin?.number}:${pin?.pad}`);
    pinNumbers.add(String(pin?.number));
    padNumbers.add(String(pin?.pad));
  }
  if (sources.length === 0) {
    fail(result, "source_invalid", "At least one source is required", [part.reference ?? "unknown"]);
  } else {
    for (const source of sources) {
      if (!validObject(source) || !source.id || !source.locator || !ISO_DATE.test(source.retrievedAt ?? "")) {
        fail(result, "source_invalid", "Sources require an ID, retrieval date and locator", [part.reference ?? "unknown"]);
      }
    }
    sourceClaims(part, sources, result);
  }
  const sourceIds = new Set(sources.filter(validObject).map(source => source.id));
  const reviewedSourceIds = part.sourceReview?.sourceIds;
  if (!validObject(part.sourceReview) || part.sourceReview.state !== "reviewed" || !part.sourceReview.reviewer || !part.sourceReview.reviewedAt || !Array.isArray(reviewedSourceIds) || reviewedSourceIds.length === 0 || reviewedSourceIds.some(id => !sourceIds.has(id))) {
    fail(result, "source_review_missing", "Source review must identify a reviewer and reviewed state", [part.reference ?? "unknown"]);
  }
  const footprint = input.design?.footprintSources?.[part.footprintId];
  if (typeof footprint !== "string") {
    fail(result, "footprint_missing", "Referenced footprint source bytes are missing", [part.reference ?? "unknown"]);
  } else {
    if (sha256(footprint) !== part.footprintHash) fail(result, "footprint_hash", "Footprint source bytes do not match the recorded hash", [part.reference]);
    const pads = parsePads(footprint);
    const mappedPads = new Set(pinMap.map(pin => String(pin.pad)));
    if (pads.length !== mappedPads.size || pads.some(pad => !mappedPads.has(String(pad)))) {
      fail(result, "pad_mapping", "Footprint pads do not match the declared pin mapping", [part.reference]);
    }
  }
  for (const observation of sourcing) {
    if (observation?.expiresAt && Date.parse(observation.expiresAt) < Date.now()) {
      fail(result, "sourcing_stale", "Commercial evidence is expired", [part.reference]);
    }
  }
  for (const assessment of assessments) {
    if (!validObject(assessment) || !["verified", "provisional", "unknown", "conflicting", "stale", "blocked"].includes(assessment.state)) {
      fail(result, "assessment_invalid", "Engineering assessments require a valid maturity state", [part.reference]);
    } else if (assessment.state !== "verified") {
      result.findings.push(finding("assessment_unreviewed", assessment.state, "Engineering assessment is not verified", [part.reference]));
    }
  }
}

export function validatePartEvidence(input) {
  const result = { status: "error", mappingStatus: "error", findings: [], evidenceHash: null };
  if (!validObject(input) || !validObject(input.parts) || !Array.isArray(input.parts.parts) || !validObject(input.design) || !Array.isArray(input.design.components) || !validObject(input.design.footprintSources)) {
    fail(result, "input_invalid", "Part evidence input must include parts and design records");
    return result;
  }
  const parts = input.parts.parts;
  const references = new Set();
  for (const part of parts) {
    if (part?.reference && references.has(part.reference)) fail(result, "duplicate_reference", "Part references must be unique", [part.reference]);
    if (part?.reference) references.add(part.reference);
    validatePart(part, input, result);
  }
  const components = input.design.components;
  const componentRefs = new Set(components.map(component => component?.reference));
  if (componentRefs.size !== components.length || componentRefs.size !== references.size || [...references].some(reference => !componentRefs.has(reference))) {
    fail(result, "design_inventory", "Part and design component inventories differ");
  }
  for (const component of components) {
    const part = parts.find(candidate => candidate.reference === component?.reference);
    if (!part) continue;
    for (const [partField, componentField] of [["mpn", "mpn"], ["manufacturer", "manufacturer"], ["footprintId", "footprintId"]]) {
      if (part[partField] !== component[componentField]) fail(result, "design_identity", `${component.reference} design identity differs from part evidence`, [component.reference]);
    }
    if (part.package?.code !== component.packageCode) fail(result, "design_identity", `${component.reference} package differs from part evidence`, [component.reference]);
    if (canonical(part.pinMap ?? []) !== canonical(component.pins)) fail(result, "pin_mapping", `${component.reference} design pins differ from part evidence`, [component.reference]);
  }
  if (!HEX.test(input.requirementsHash ?? "") || input.requirementsHash !== input.parts.requirementsHash) {
    fail(result, "requirements_stale", "Part evidence is not bound to the current requirements hash");
  }
  result.evidenceHash = sha256(canonical({ requirementsHash: input.requirementsHash, parts: input.parts, design: input.design }));
  result.mappingStatus = result.findings.some(finding => ["part_identity", "package_ambiguous", "pin_mapping", "footprint_hash", "footprint_missing", "pad_mapping", "design_identity", "design_inventory", "input_invalid"].includes(finding.code)) ? "error" : "pass";
  if (result.findings.length === 0) result.status = "pass";
  else if (result.mappingStatus === "pass" && result.findings.every(item => ["sourcing_stale", "requirements_stale", "assessment_unreviewed"].includes(item.code))) result.status = "insufficient_evidence";
  else result.status = "insufficient_evidence";
  return result;
}
