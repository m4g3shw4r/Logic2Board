import { observation as obs, finding } from "../../project-model/src/model.mjs";
const equal = (a,b) => a.x === b.x && a.y === b.y;
const key = p => p.x + "," + p.y;
const cross = (a,b,c) => (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const within = (a,b,p) => cross(a,b,p) === 0 && p.x >= Math.min(a.x,b.x) && p.x <= Math.max(a.x,b.x) && p.y >= Math.min(a.y,b.y) && p.y <= Math.max(a.y,b.y);

export function inspectOutline(board) {
  const provenance = board.provenance, items = board.outline;
  const result = (presence, closure, validity, reason, state) => ({ presence: obs(presence,state,provenance), closure: obs(closure,state,provenance), validity: obs(validity,state,provenance), reason });
  if (!board.outlineComplete) return result(items.length ? true : null,null,null,"Footprint-local outline geometry is unsupported","unknown");
  if (!items.length) return result(false,"absent",false,"No outline geometry","verified");
  if (items.some(i => i.geometrySupported === false || !["line","rect","circle"].includes(i.kind))) return result(true,null,null,"Unsupported outline primitive","unknown");
  if (items.some(i => i.kind === "circle")) {
    if (items.length !== 1) return result(true,null,null,"Mixed or multiple circular contours need native validation","unknown");
    const center = items[0].center.value, end = items[0].end.value;
    if (!center || !end) return result(true,null,null,"Missing circle geometry","unknown");
    const valid = !equal(center,end);
    return result(true,valid ? "closed" : "invalid",valid,valid ? "One nonzero circular contour" : "Zero-radius circle","verified");
  }
  const edges = [];
  for (const item of items) {
    const a = item.start.value, b = item.end.value;
    if (!a || !b) return result(true,null,null,"Missing outline coordinates","unknown");
    if (item.kind === "rect") edges.push([a,{x:b.x,y:a.y}],[{x:b.x,y:a.y},b],[b,{x:a.x,y:b.y}],[{x:a.x,y:b.y},a]);
    else edges.push([a,b]);
  }
  if (edges.length > 2000) return result(true,null,null,"Outline exceeds intersection-check limit","unknown");
  if (edges.some(([a,b]) => equal(a,b))) return result(true,"invalid",false,"Zero-length outline edge","verified");
  const adjacency = new Map();
  edges.forEach(([a,b], index) => { for (const p of [a,b]) { const list = adjacency.get(key(p)) ?? []; list.push(index); adjacency.set(key(p),list); } });
  if ([...adjacency.values()].some(l => l.length > 2)) return result(true,"invalid",false,"Branch or overlapping endpoint","verified");
  for (let i=0;i<edges.length;i++) for (let j=i+1;j<edges.length;j++) {
    const [a,b] = edges[i], [c,d] = edges[j];
    const shared = [a,b].filter(p => equal(p,c) || equal(p,d));
    if (shared.length === 2) return result(true,"invalid",false,"Duplicate outline edge","verified");
    const proper = cross(a,b,c)*cross(a,b,d)<0 && cross(c,d,a)*cross(c,d,b)<0;
    const touching = [c,d].some(p => within(a,b,p) && !shared.some(s => equal(s,p))) || [a,b].some(p => within(c,d,p) && !shared.some(s => equal(s,p)));
    if (proper || touching) return result(true,"invalid",false,"Intersecting or overlapping outline edges","verified");
  }
  if ([...adjacency.values()].some(l => l.length !== 2)) return result(true,"open",false,"Endpoints do not join exactly; no tolerance is guessed","verified");
  return result(true,"closed",true,"Nonintersecting closed straight-edge contours; no native DRC claim","verified");
}
export function inspectBoard(board) {
  if (!board) return { state:"unknown", counts:null, outline:null, placement:null, findings:[finding("missing_board","unknown","No readable PCB supplied","Supply a supported PCB file.")] };
  const outline = inspectOutline(board), findings = [];
  const counts = Object.fromEntries(["footprints","nets","tracks","vias","zones","layers"].map(n => [n,obs(board[n].length,"verified",board.provenance)]));
  counts.pads = obs(board.footprints.reduce((sum,fp)=>sum+fp.pads.length,0),"verified",board.provenance);
  const placement = {positionRecorded:0, explicitlyUnplaced:0, unknown:0, completeness:obs(null)};
  for (const fp of board.footprints) {
    if (fp.placement.value === "unplaced") placement.explicitlyUnplaced++;
    else if (fp.position.value) placement.positionRecorded++;
    else placement.unknown++;
  }
  if (!board.footprints.length) findings.push(finding("empty_board","blocked","PCB has zero footprints; rule-check success cannot establish completeness","Import intended components and establish parity.",[board.id],board.provenance));
  if (outline.validity.value === false) findings.push(finding("invalid_outline","blocked",outline.reason,"Create or repair the outline in KiCad.",[board.id],board.provenance));
  else if (outline.validity.value === null) findings.push(finding("unknown_outline","unknown",outline.reason,"Validate the outline in KiCad or add supported geometry evidence.",[board.id],board.provenance));
  if (board.footprints.length) findings.push(finding("placement_unverified","unknown","Stored coordinates do not prove completed placement or board containment","Review placement and clearance in KiCad.",board.footprints.map(fp=>fp.id),board.provenance));
  return {state:findings.some(f=>f.state==="blocked")?"blocked":"unknown",inventoryScope:"Recognized constructs only; consult retained unknown data",counts,outline,placement,findings};
}
