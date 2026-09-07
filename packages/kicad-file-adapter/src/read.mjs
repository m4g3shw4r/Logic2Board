import { createHash } from "node:crypto";
import { observation as obs, finding } from "../../project-model/src/model.mjs";
import { parseSExpression, tag, children, child, atoms, scalar, numeric } from "./sexpr.mjs";
import { selectFileAdapter } from "./registry.mjs";

export function readNative(text, { sourceId = "input", bytes = Buffer.from(text) } = {}) {
  const root = parseSExpression(text);
  const format = tag(root), version = scalar(root, "version");
  const adapter = selectFileAdapter(format, version);
  const source = {
    id: sourceId, sha256: createHash("sha256").update(bytes).digest("hex"),
    format, formatVersion: version, adapter,
    generator: scalar(root, "generator"), generatorVersion: scalar(root, "generator_version"),
    nativeToolVersion: null, validationPath: "read-only-file-parser"
  };
  const findings = [], unknown = [];
  const provenance = (node) => [{ sourceId, start: node.start, end: node.end }];
  const o = (value, node = root, state) => obs(value, state, provenance(node));
  const issue = (code, state, message, action, node = root) => findings.push(finding(code, state, message, action, [], provenance(node)));
  if (children(root, "version").length !== 1) throw new SyntaxError("Exactly one format version is required");
  if (!adapter) return { source, findings: [finding("unsupported_format", "blocked", `Unsupported ${format} format revision ${version}`, "Use a documented adapter or an explicitly exported supported native format.", [], provenance(root))], board: null, schematic: null };
  const raw = (node) => ({ token: tag(node), text: text.slice(node.start, node.end), provenance: provenance(node) });
  const retain = (node, reason = "Construct retained but not interpreted") => {
    unknown.push({ ...raw(node), state: "unknown", reason });
    issue("unsupported_construct", "unknown", `${tag(node)}: ${reason}`, "Inspect the source with KiCad; add fixture-backed adapter support before relying on this data.", node);
  };
  const check = (node, supported) => {
    const known = new Set(supported.split(" "));
    for (const entry of children(node)) if (!known.has(tag(entry))) retain(entry);
  };
  const get = (node, name) => {
    const matches = children(node, name);
    if (matches.length > 1) issue("duplicate_field", "blocked", `Repeated singleton field ${name}`, "Repair the ambiguous source field in KiCad.", node);
    return matches.length === 1 ? matches[0] : null;
  };
  const str = (node, name) => o(atoms(get(node, name))[0] ?? null, get(node, name) ?? node);
  const num = (node, name) => {
    const entry = get(node, name), value = numeric(atoms(entry)[0]);
    if (entry && value === null) issue("invalid_number", "blocked", `Invalid numeric ${name}`, "Repair the numeric field in KiCad.", entry);
    return o(value, entry ?? node);
  };
  const xy = (node, name = "at", angle = false) => {
    const entry = get(node, name), values = atoms(entry);
    if (!entry) return o(null, node);
    const x = numeric(values[0]), y = numeric(values[1]);
    const rotation = values[2] === undefined ? null : numeric(values[2]);
    if (x === null || y === null || (angle && values[2] !== undefined && rotation === null)) {
      issue("invalid_coordinate", "blocked", `Invalid ${name} coordinate`, "Repair the coordinate in KiCad.", entry);
      return o(null, entry, "blocked");
    }
    return o(angle ? { x, y, rotation } : { x, y }, entry);
  };
  const entity = (node, kind) => ({ id: `${sourceId}#${scalar(node, "uuid") ?? scalar(node, "tstamp") ?? `${kind}@${node.start}`}`, provenance: provenance(node) });
  const property = (node, name) => {
    const entries = children(node, "property").filter((p) => atoms(p)[0] === name);
    if (entries.length > 1) {
      issue("duplicate_property", "blocked", `Repeated ${name} property`, "Resolve duplicate properties in KiCad.", node);
      return o(null, node, "conflicting");
    }
    return entries[0] ? o(atoms(entries[0])[1] ?? null, entries[0]) : o(null, node);
  };

  if (format === "kicad_pcb") {
    const netNodes = children(root, "net");
    const nets = netNodes.map((node) => {
      const values = atoms(node);
      const name = adapter.netEncoding === "name" ? values[0] : values[1];
      if (name === undefined || (adapter.netEncoding === "code-and-name" && numeric(values[0]) === null)) issue("invalid_net", "blocked", "Malformed net declaration", "Repair the net declaration in KiCad.", node);
      return { ...entity(node, "net"), code: o(adapter.netEncoding === "name" ? null : values[0], node), name: o(name ?? null, node) };
    });
    const netRef = (node) => {
      const entry = get(node, "net"), values = atoms(entry);
      if (!entry) return o(null, node);
      if (adapter.netEncoding === "name") {
        if (values.length !== 1) { issue("invalid_net", "blocked", "Name-based net requires exactly one name", "Repair the net assignment.", entry); return o(null, entry, "blocked"); }
        if (values[0] && !nets.some(net => net.name.value === values[0])) nets.push({ ...entity(entry, "net"), code: o(null, entry), name: o(values[0], entry) });
        return o(values[0], entry);
      }
      const matches = nets.filter((net) => net.code.value === values[0]);
      if (matches.length > 1 || (matches.length === 1 && values[1] !== undefined && values[1] !== matches[0].name.value)) {
        issue("conflicting_net", "conflicting", "Net code and name disagree or code is duplicated", "Resolve the net declaration and item assignment in KiCad.", entry);
        return o(null, entry, "conflicting");
      }
      if (values[0] === "0" && (!values[1] || values[1] === "")) return o("", entry);
      if (!matches.length) {
        issue("undefined_net", "unknown", `Net code ${values[0]} has no board declaration`, "Restore the net declaration in KiCad.", entry);
        return o(null, entry);
      }
      return o(matches[0].name.value, entry);
    };
    const graphicFields = new Set("start end mid center layer stroke fill uuid tstamp width locked".split(" "));
    const graphics = (node) => ({ ...entity(node, "graphic"), geometrySupported: children(node).every(n => graphicFields.has(tag(n))), kind: tag(node).replace(/^gr_/, ""), start: xy(node, "start"), end: xy(node, "end"), mid: xy(node, "mid"), center: xy(node, "center"), layer: str(node, "layer"), raw: raw(node) });
    const footprints = children(root, "footprint").map((node) => {
      const field = (name, legacy) => {
        const modern = property(node, name);
        const old = children(node, "fp_text").filter((entry) => atoms(entry)[0] === legacy);
        if (old.length > 1 || (modern.value !== null && old.length && atoms(old[0])[1] !== modern.value)) {
          issue("conflicting_property", "conflicting", `${name} fields disagree`, "Resolve footprint fields in KiCad.", node);
          return o(null, node, "conflicting");
        }
        return modern.value !== null ? modern : old.length ? o(atoms(old[0])[1] ?? null, old[0]) : modern;
      };
      const pads = children(node, "pad").map((pad) => {
        check(pad, "at size drill layers net uuid tstamp pinfunction pintype");
        return { ...entity(pad, "pad"), number: o(atoms(pad)[0] ?? null, pad), type: o(atoms(pad)[1] ?? null, pad), shape: o(atoms(pad)[2] ?? null, pad), position: xy(pad, "at", true), size: xy(pad, "size"), layers: o(atoms(get(pad, "layers")), pad), net: netRef(pad), pinFunction: str(pad, "pinfunction"), pinType: str(pad, "pintype"), ruleMetadata: o(raw(pad), pad, "provisional") };
      });
      check(node, "layer at uuid tstamp property fp_text pad attr path version generator generator_version");
      for (const nested of children(node).filter((item) => scalar(item, "layer") === "Edge.Cuts")) issue("footprint_outline_unsupported", "unknown", "Footprint-local outline geometry requires transforms", "Review the outline in KiCad; do not rely on board-only closure.", nested);
      const position = xy(node, "at", true);
      return { ...entity(node, "footprint"), libraryId: o(atoms(node)[0] ?? null, node), reference: field("Reference", "reference"), value: field("Value", "value"), position, placement: o(position.value ? "position_recorded" : "unknown", node, position.value ? "provisional" : "unknown"), layer: str(node, "layer"), attributes: o(atoms(get(node, "attr")), node), schematicPath: str(node, "path"), pads, ruleMetadata: o(raw(node), node, "provisional") };
    });
    const tracks = [...children(root, "segment"), ...children(root, "arc")].map((node) => {
      check(node, "start end mid width layer net uuid tstamp locked");
      return { ...entity(node, "track"), kind: tag(node), start: xy(node, "start"), end: xy(node, "end"), mid: xy(node, "mid"), width: num(node, "width"), layer: str(node, "layer"), net: netRef(node) };
    });
    const vias = children(root, "via").map((node) => {
      check(node, "at size drill layers net uuid tstamp locked");
      return { ...entity(node, "via"), position: xy(node), size: num(node, "size"), drill: num(node, "drill"), layers: o(atoms(get(node, "layers")), node), net: netRef(node), ruleMetadata: o(raw(node), node, "provisional") };
    });
    const zones = children(root, "zone").map((node) => {
      check(node, "net net_name layer layers uuid tstamp name");
      return { ...entity(node, "zone"), net: netRef(node), layers: o(child(node, "layers") ? atoms(child(node, "layers")) : scalar(node, "layer") === null ? null : [scalar(node, "layer")], node), keepout: o(child(node, "keepout") ? true : null, node), ruleMetadata: o(raw(node), node, "provisional") };
    });
    const outlineNodes = children(root).filter((node) => scalar(node, "layer") === "Edge.Cuts");
    for (const node of outlineNodes) check(node, [...graphicFields].join(" "));
    for (const node of outlineNodes) if (!["gr_line", "gr_rect", "gr_circle"].includes(tag(node))) retain(node, "Outline geometry is not supported for closure validation");
    check(root, "version generator generator_version general paper layers setup net footprint segment arc via zone gr_line gr_rect gr_circle");
    // Defaults and rule inheritance require the native engine; preserve source instead of inventing values.
    const setup = get(root, "setup");
    if (setup) for (const node of children(setup)) retain(node, "Rule setting retained; effective rules are not evaluated");
    const layerNode = get(root, "layers");
    const layers = children(layerNode).map((node) => ({ ...entity(node, "layer"), ordinal: o(numeric(tag(node)), node), name: o(atoms(node)[0] ?? null, node), type: o(atoms(node)[1] ?? null, node) }));
    if (!layerNode || !layers.length) issue("missing_layers", "blocked", "Board has no layer table", "Restore the board layer table in KiCad.");
    return { source, findings, schematic: null, board: { id: `${sourceId}#board`, provenance: provenance(root), footprints, nets, tracks, vias, zones, layers, outline: outlineNodes.map(graphics), outlineComplete: !findings.some((f) => f.code === "footprint_outline_unsupported"), thickness: num(child(root, "general"), "thickness"), ruleMetadata: o(setup ? raw(setup) : null, setup ?? root, setup ? "provisional" : "unknown"), unknown } };
  }

  if (format === "export") {
    const components = child(root, "components"), netlist = child(root, "nets");
    if (!components || !netlist) issue("incomplete_netlist", "blocked", "Native netlist requires components and nets sections", "Export a complete KiCad s-expression netlist.");
    for (const node of children(components, "comp")) check(node, "ref value footprint libsource property sheetpath tstamps fields datasheet description");
    for (const node of children(netlist, "net")) {
      check(node, "code name node");
      for (const member of children(node, "node")) check(member, "ref pin pinfunction pintype");
    }
    const symbols = children(components, "comp").map((node) => ({ ...entity(node, "symbol"), reference: str(node, "ref"), value: str(node, "value"), footprint: str(node, "footprint"), libraryId: o(child(node, "libsource") ? `${scalar(child(node, "libsource"), "lib")}:${scalar(child(node, "libsource"), "part")}` : null, node), unit: o(null, node), onBoard: o(!children(node, "property").some(p => scalar(p, "name") === "exclude_from_board"), node), pins: [], pinInventory: o(null, node), instances: [], ruleMetadata: o(raw(node), node, "provisional") }));
    const nets = children(netlist, "net").map((node) => ({ ...entity(node, "net"), name: str(node, "name"), members: children(node, "node").map((member) => ({ reference: str(member, "ref"), pin: str(member, "pin"), provenance: provenance(member) })) }));
    const libparts = children(child(root, "libparts"), "libpart");
    for (const symbol of symbols) {
      const parts = libparts.filter((part) => `${scalar(part, "lib")}:${scalar(part, "part")}` === symbol.libraryId.value);
      if (parts.length === 1 && child(parts[0], "pins")) {
        symbol.pins = children(child(parts[0], "pins"), "pin").map((pin) => ({ ...entity(pin, "pin"), id: symbol.id + "/" + entity(pin, "pin").id, number: str(pin, "num"), name: str(pin, "name"), electricalType: str(pin, "type"), net: o(null, pin) }));
        symbol.pinInventory = o(true, parts[0]);
      }
      for (const net of nets) for (const member of net.members.filter((m) => m.reference.value === symbol.reference.value)) {
        let pin = symbol.pins.find((p) => p.number.value === member.pin.value);
        if (!pin) {
          pin = { id: `${symbol.id}/pin/${member.pin.value}`, provenance: member.provenance, number: member.pin, name: obs(null), electricalType: obs(null), net: obs(null) };
          symbol.pins.push(pin);
        }
        if (pin.net.value !== null && pin.net.value !== net.name.value) {
          pin.net = obs(null, "conflicting", member.provenance);
          issue("multiple_pin_nets", "conflicting", `Pin ${symbol.reference.value}.${pin.number.value} occurs in multiple nets`, "Export again after resolving connectivity.");
        } else if (pin.net.state !== "conflicting") pin.net = net.name;
      }
    }
    for (const net of nets) for (const member of net.members) if (!symbols.some((s) => s.reference.value === member.reference.value)) issue("unmatched_net_member", "conflicting", `Net member ${member.reference.value} has no component`, "Restore the component or re-export the netlist.");
    issue("unbound_export", "provisional", "Netlist is authoritative only for its exported snapshot; freshness against an external schematic is unproven", "Re-export from the current schematic and bind source hashes before claiming live parity.");
    check(root, "version design components libparts libraries nets");
    return { source, findings, board: null, schematic: { id: `${sourceId}#schematic`, provenance: provenance(root), symbols, nets, connectivity: o(true, netlist ?? root, "provisional"), hierarchy: [], unknown } };
  }

  const libSymbols = children(child(root, "lib_symbols"), "symbol");
  const symbols = children(root, "symbol").map((node) => {
    const libraryId = str(node, "lib_id"), unit = num(node, "unit");
    const definitions = libSymbols.filter((lib) => atoms(lib)[0] === libraryId.value);
    let pinInventory = o(null, node), pins = [];
    if (definitions.length === 1 && unit.value !== null && !child(definitions[0], "extends")) {
      const pinNodes = children(definitions[0], "symbol").filter((part) => {
        const match = atoms(part)[0]?.match(/_(\d+)_(\d+)$/);
        const style = numeric(scalar(node, "convert")) ?? 1;
        return match && [0, unit.value].includes(Number(match[1])) && [0, style].includes(Number(match[2]));
      }).flatMap((part) => children(part, "pin"));
      pins = pinNodes.map((pin) => ({ ...entity(pin, "pin"), id: entity(node, "symbol").id + "/" + entity(pin, "pin").id, number: str(pin, "number"), name: str(pin, "name"), electricalType: o(atoms(pin)[0] ?? null, pin), net: o(null, pin) }));
      pinInventory = o(pinNodes.length ? true : null, definitions[0]);
    } else issue("unknown_pin_inventory", "unknown", "Symbol pin inventory could not be resolved from an embedded definition", "Provide a supported embedded library definition or native netlist export.", node);
    check(node, "lib_id lib_name at mirror unit convert in_bom on_board dnp fields_autoplaced uuid property pin instances");
    const instances = children(child(node, "instances"), "project").flatMap((project) => children(project, "path").map((path) => ({ project: atoms(project)[0] ?? null, path: atoms(path)[0] ?? null, reference: str(path, "reference"), unit: num(path, "unit"), provenance: provenance(path) })));
    if (instances.length > 1) issue("ambiguous_symbol_instances", "unknown", "Multiple instance contexts need hierarchy resolution", "Inspect a native netlist exported from the selected root project.", node);
    return { ...entity(node, "symbol"), reference: property(node, "Reference"), value: property(node, "Value"), footprint: property(node, "Footprint"), libraryId, unit, onBoard: o(scalar(node, "on_board") === "yes" ? true : scalar(node, "on_board") === "no" ? false : null, node), position: xy(node, "at", true), pins, pinInventory, instances, ruleMetadata: o(raw(node), node, "provisional") };
  });
  const hierarchy = children(root, "sheet").map((node) => ({ ...entity(node, "sheet"), name: property(node, "Sheetname"), file: property(node, "Sheetfile"), raw: raw(node) }));
  if (hierarchy.length) issue("hierarchy_unresolved", "unknown", "Child sheets are recorded but not traversed", "Inspect a flattened native netlist exported from the root schematic.");
  issue("connectivity_unresolved", "unknown", "Schematic wire, label, bus and power semantics require a native netlist export", "Inspect a KiCad s-expression .net export alongside the PCB for pin/net parity.");
  check(root, "version generator generator_version uuid paper lib_symbols symbol sheet");
  return { source, findings, board: null, schematic: { id: `${sourceId}#schematic`, provenance: provenance(root), symbols, nets: [], connectivity: o(null), hierarchy, unknown } };
}
