// Explicit released format revisions, not date ranges or installed application versions.
// Sources and operation-level evidence are recorded in docs/DAY3_DESIGN_INTELLIGENCE.md.
const FORMATS = {
  kicad_pcb: { "20211014": 6, "20221018": 7, "20240108": 8, "20241229": 9, "20260206": 10 },
  kicad_sch: { "20211123": 6, "20230121": 7, "20231120": 8, "20250114": 9, "20260306": 10 },
  export: { D: null, E: null }
};

export function selectFileAdapter(root, formatVersion) {
  if (!Object.hasOwn(FORMATS[root] ?? {}, formatVersion)) return null;
  return {
    id: `kicad-${root}-${formatVersion}-read-v1`, format: root, formatVersion,
    formatGeneration: FORMATS[root][formatVersion], status: "provisional",
    capabilities: { read: true, write: false, nativeCheck: false },
    coverage: "Synthetic subset tests; no full-format or round-trip claim",
    netEncoding: root === "kicad_pcb" && formatVersion === "20260206" ? "name" : "code-and-name"
  };
}

// This is deliberately narrower than the reader.  It is backed by the Day 4
// synthetic round-trip fixture and changes only an existing footprint `at`
// clause without serializing the rest of the S-expression.
export function selectMutationAdapter(root, formatVersion, operation) {
  if (root !== "kicad_pcb" || formatVersion !== "20260206" || operation !== "move_footprint") return null;
  return {
    id: "kicad-pcb-20260206-move-footprint-v1",
    format: root, formatVersion, formatGeneration: 10, status: "provisional",
    capabilities: { preview: true, apply: true, rollback: true, nativeCheck: "optional" },
    coverage: "Synthetic generic footprint move; byte-preserving splice plus parse/reopen comparison. Native KiCad DRC execution is recorded when available, but this fixture has not established connectivity-preserving movement. Not general KiCad write compatibility."
  };
}
