import { aggregateState, finding } from "../../project-model/src/model.mjs";
const known = (f) => f && ["verified", "provisional"].includes(f.state) && f.value !== null;
const meaningful = (f) => known(f) && typeof f.value === "string" && f.value.trim() !== "";

export function reconcile(design) {
  const findings = design.findings.filter(f => ["stale","blocked","conflicting"].includes(f.state)), matches = [];
  const add = (code, state, message, action, entities = []) => findings.push(finding(code, state, message, action, entities.map(e => e.id), entities.flatMap(e => e.provenance ?? [])));
  const group = (entities, side) => {
    const result = new Map();
    for (const entity of entities) {
      if (!meaningful(entity.reference) || entity.reference.value.includes("?")) {
        add("missing_reference", "conflicting", side + " item has no usable reference", "Annotate with a unique reference and synchronize.", [entity]); continue;
      }
      const list = result.get(entity.reference.value) ?? [];
      list.push(entity); result.set(entity.reference.value, list);
    }
    return result;
  };
  const schematic = group((design.schematic?.symbols ?? []).filter(s => s.onBoard.value !== false), "Schematic");
  const board = group(design.board?.footprints ?? [], "PCB");
  for (const [reference, symbols] of schematic) {
    if (symbols.length <= 1) continue;
    const units = symbols.map(s => known(s.unit) ? s.unit.value : null);
    const coherent = ["libraryId", "footprint", "value"].every(k => symbols.every(s => meaningful(s[k]) && s[k].value === symbols[0][k].value));
    if (!coherent || units.includes(null) || new Set(units).size !== units.length) {
      add("duplicate_reference", "conflicting", "Ambiguous schematic reference " + reference, "Resolve duplicate references or conflicting multi-unit identity.", symbols);
      schematic.set(reference, []);
    }
  }
  for (const [reference, fps] of board) if (fps.length > 1) add("duplicate_reference", "conflicting", "Duplicate PCB reference " + reference, "Give each physical footprint a unique reference.", fps);
  if (!design.schematic || !design.board) add("missing_design_side", "unknown", "Both schematic (or native netlist) and PCB are required", "Supply one same-stem schematic/netlist and board pair.");
  if (design.schematic && design.board) {
    for (const [reference, symbols] of schematic) {
      if (!symbols.length) continue;
      const fps = board.get(reference) ?? [];
      if (!fps.length) {
        add("missing_footprint", symbols.every(s => s.onBoard.value === true) ? "conflicting" : "unknown", "No PCB footprint matches " + reference, "Verify board inclusion and synchronize this symbol.", symbols); continue;
      }
      if (fps.length !== 1) continue;
      const fp = fps[0], symbol = symbols[0];
      matches.push({ reference, symbolIds: symbols.map(s => s.id), footprintId: fp.id });
      for (const [sk, bk, code] of [["footprint", "libraryId", "footprint_mismatch"], ["value", "value", "value_mismatch"]]) {
        if (!meaningful(symbol[sk]) || !meaningful(fp[bk])) add("unknown_" + code, "unknown", reference + " lacks comparable " + sk, "Assign and synchronize the missing identity field.", [symbol, fp]);
        else if (symbol[sk].value !== fp[bk].value) add(code, "conflicting", reference + ": " + symbol[sk].value + " differs from PCB " + fp[bk].value, "Review intended identity and update the PCB from the schematic.", [symbol, fp]);
      }
      const pinMap = new Map(), padMap = new Map();
      for (const pin of symbols.flatMap(s => s.pins)) {
        if (!meaningful(pin.number)) { add("missing_pin_number", "unknown", reference + " has an unidentified pin", "Resolve the symbol pin definition.", [symbol, pin]); continue; }
        const list = pinMap.get(pin.number.value) ?? []; list.push(pin); pinMap.set(pin.number.value, list);
      }
      for (const pad of fp.pads) {
        if (!meaningful(pad.number)) {
          if (pad.type.value !== "np_thru_hole") add("unmatched_pad", "unknown", reference + " has an unnumbered pad", "Confirm mechanical intent or assign a pin number.", [fp, pad]);
          continue;
        }
        const list = padMap.get(pad.number.value) ?? []; list.push(pad); padMap.set(pad.number.value, list);
      }
      for (const [number, pins] of pinMap) {
        const pads = padMap.get(number) ?? [];
        if (!pads.length) { add("missing_pad", "conflicting", reference + "." + number + " has no PCB pad", "Repair the footprint pin-to-pad mapping.", [symbol, ...pins, fp]); continue; }
        const pinNets = new Set(pins.filter(p => known(p.net)).map(p => p.net.value));
        if (pinNets.size > 1) add("conflicting_pin_nets", "conflicting", reference + "." + number + " has conflicting logical nets", "Resolve multi-unit or stacked pin connectivity.", pins);
        // Repeated physical pad numbers are legal; compare every copy.
        for (const pin of pins) for (const pad of pads) {
          if (!known(pin.net) || !known(pad.net)) add("unknown_net_parity", aggregateState([pin.net.state, pad.net.state]), reference + "." + number + " net parity is unknown", "Use a current native netlist and resolve missing assignments.", [pin, pad]);
          else if (pin.net.value !== pad.net.value) add("net_mismatch", "conflicting", reference + "." + number + ": schematic net " + JSON.stringify(pin.net.value) + " differs from PCB " + JSON.stringify(pad.net.value), "Synchronize the PCB with the intended schematic net.", [pin, pad]);
        }
      }
      for (const [number, pads] of padMap) if (!pinMap.has(number)) add("unmatched_pad", symbols.every(s => s.pinInventory.value === true) ? "conflicting" : "unknown", reference + "." + number + " has no known schematic pin", "Verify complete pin inventory and footprint mapping.", [symbol, ...pads]);
    }
    for (const [reference, fps] of board) if (!schematic.has(reference) && !fps.every(fp => fp.attributes.value?.includes("board_only"))) add("unmatched_footprint", design.schematic.hierarchy.length ? "unknown" : "conflicting", "PCB reference " + reference + " has no schematic symbol", "Confirm board-only intent or synchronize the design.", fps);
  }
  if (design.schematic && design.board && known(design.schematic.connectivity)) {
    const schematicNets = new Set(design.schematic.nets.filter(n => meaningful(n.name)).map(n => n.name.value));
    const boardNets = new Set(design.board.nets.filter(n => meaningful(n.name)).map(n => n.name.value));
    for (const net of design.schematic.nets) if (meaningful(net.name) && !boardNets.has(net.name.value)) add("missing_board_net", "conflicting", "Schematic net has no PCB counterpart: " + net.name.value, "Synchronize the intended net inventory with the PCB.", [net]);
    for (const net of design.board.nets) if (meaningful(net.name) && !schematicNets.has(net.name.value)) add("unmatched_board_net", "conflicting", "PCB net has no schematic counterpart: " + net.name.value, "Review stale or board-only connectivity and synchronize.", [net]);
  }
  for (const fp of design.board?.footprints ?? []) if (fp.placement.value === "unplaced" || !fp.position.value) add("unplaced_footprint", fp.placement.value === "unplaced" ? "blocked" : "unknown", "Placement unresolved for " + (fp.reference.value ?? fp.id), "Review and place the footprint in KiCad.", [fp]);
  if (design.schematic && !known(design.schematic.connectivity)) add("unknown_connectivity", design.schematic.connectivity.state, "Schematic connectivity is unresolved", "Supply a native netlist export; wires are not inferred.");
  const state = aggregateState([...findings.map(f => f.state), design.schematic?.connectivity.state ?? "unknown", ...(matches.length ? ["verified"] : ["unknown"])]);
  return { state, status: findings.some(f => ["conflicting", "blocked"].includes(f.state)) ? "fail" : state === "verified" ? "pass" : "insufficient_evidence", matches, findings };
}
