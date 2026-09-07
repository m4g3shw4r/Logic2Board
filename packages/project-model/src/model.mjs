export const IR_VERSION = "1.0.0";
export const MATURITY_STATES = Object.freeze(["verified", "provisional", "unknown", "conflicting", "stale", "blocked"]);
export const DESIGN_STAGES = Object.freeze(["schematic_only", "footprints_imported", "placement_in_progress", "routing_in_progress", "electrically_closed", "fabrication_candidate"]);

export function observation(value, state = value === null ? "unknown" : "verified", provenance = []) {
  if (!MATURITY_STATES.includes(state)) throw new TypeError(`Invalid maturity state: ${state}`);
  return { value, state, provenance };
}

export function finding(code, state, message, action, entities = [], provenance = []) {
  if (!MATURITY_STATES.includes(state)) throw new TypeError(`Invalid maturity state: ${state}`);
  return { code, state, severity: ["blocked", "conflicting"].includes(state) ? "error" : "warning", message, action, entities, provenance };
}

export function aggregateState(states) {
  for (const state of ["blocked", "conflicting", "stale", "unknown", "provisional", "verified"]) {
    if (states.includes(state)) return state;
  }
  return "unknown";
}

export function createDesign() {
  return { irVersion: IR_VERSION, units: { length: "mm", angle: "deg" }, sources: [], schematic: null, board: null, findings: [] };
}

/** Hash-bound evidence only; timestamps and zero rule violations are not completeness proof. */
export function evidenceFreshness(evidence, sources) {
  if (!evidence?.sourceHashes || !Object.keys(evidence.sourceHashes).length) return observation(null);
  const current = new Map(sources.map((source) => [source.id, source.sha256]));
  if (Object.keys(evidence.sourceHashes).some(id => !current.has(id))) return observation(false, "stale");
  if (sources.some(source => !Object.hasOwn(evidence.sourceHashes, source.id))) return observation(null);
  const fresh = Object.entries(evidence.sourceHashes).every(([id, hash]) => current.has(id) && current.get(id) === hash);
  return observation(fresh, fresh ? "verified" : "stale");
}
