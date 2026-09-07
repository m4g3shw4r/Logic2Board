import { IR_VERSION, MATURITY_STATES } from "./model.mjs";
import { assertSchema } from "./schema.mjs";
const required = (value, keys, path) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError(path + " must be an object");
  for (const key of keys) if (!Object.hasOwn(value,key)) throw new TypeError(path + "." + key + " is required");
};
export function assertDesign(design) {
  required(design,["irVersion","units","sources","schematic","board","findings"],"design");
  if (design.irVersion !== IR_VERSION) throw new TypeError("Unsupported IR version");
  if (design.units?.length !== "mm" || design.units?.angle !== "deg") throw new TypeError("Unsupported IR units");
  const array = (v,p) => {if(!Array.isArray(v)) throw new TypeError(p+" must be an array");};
  for (const k of ["sources","findings"]) array(design[k],k);
  for (const s of design.sources) {
    required(s,["id","sha256","format","formatVersion","adapter"],"source");
    if(typeof s.id!=="string" || !/^[a-f0-9]{64}$/.test(s.sha256)) throw new TypeError("Invalid source identity/hash");
  }
  if (new Set(design.sources.map(s=>s.id)).size !== design.sources.length) throw new TypeError("Duplicate source IDs");
  const entity = (v,keys,p) => required(v,["id","provenance",...keys],p);
  if (design.schematic !== null) {
    const s = design.schematic;
    entity(s,["symbols","nets","connectivity","hierarchy","unknown"],"schematic");
    for(const k of ["symbols","nets","hierarchy","unknown"]) array(s[k],"schematic."+k);
    for(const symbol of s.symbols) {
      entity(symbol,["reference","value","footprint","libraryId","unit","onBoard","pins","pinInventory","instances"],"symbol");
      array(symbol.pins,"pins"); array(symbol.instances,"instances");
      for(const pin of symbol.pins) entity(pin,["number","name","electricalType","net"],"pin");
    }
  }
  if(design.board !== null) {
    const b=design.board;
    entity(b,["footprints","nets","tracks","vias","zones","layers","outline","outlineComplete","thickness","ruleMetadata","unknown"],"board");
    for(const k of ["footprints","nets","tracks","vias","zones","layers","outline","unknown"]) array(b[k],"board."+k);
    if(typeof b.outlineComplete!=="boolean") throw new TypeError("outlineComplete must be boolean");
    for(const fp of b.footprints) {
      entity(fp,["reference","value","libraryId","position","placement","layer","attributes","pads"],"footprint");
      array(fp.pads,"pads");
      for(const pad of fp.pads) entity(pad,["number","type","shape","position","size","layers","net"],"pad");
    }
  }
  // Validate every observation, source span, and finite number, including extension fields.
  let nodes=0;
  const visit=(v,depth=0)=>{
    if(++nodes>500000 || depth>128) throw new TypeError("IR exceeds validation limits");
    if(typeof v==="number" && !Number.isFinite(v)) throw new TypeError("Nonfinite IR number");
    if(!v || typeof v!=="object") return;
    if(Object.hasOwn(v,"state") && !MATURITY_STATES.includes(v.state)) throw new TypeError("Invalid maturity state");
    if(Object.hasOwn(v,"value") && Object.hasOwn(v,"state")) required(v,["provenance"],"observation");
    if(Object.hasOwn(v,"sourceId")) {
      if(!design.sources.some(s=>s.id===v.sourceId)) throw new TypeError("Unknown provenance source");
      if(Object.hasOwn(v,"sha256")) {
        if(!/^[a-f0-9]{64}$/.test(v.sha256)) throw new TypeError("Invalid derived source hash");
      } else if(!Number.isInteger(v.start) || !Number.isInteger(v.end) || v.start<0 || v.end<v.start) throw new TypeError("Invalid provenance");
    }
    for(const child of Object.values(v)) visit(child,depth+1);
  };
  visit(design);
  assertSchema(design);
  return design;
}
